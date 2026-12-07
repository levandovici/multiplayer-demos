import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { MultiplayerClient } from '../../multiplayer-api/sdks/javascript/src/index.js';

// Host process crash recovery. Unlike handoff.mjs (clean REST leave), the
// host's socket is terminated abruptly with no leave call — the ownership
// transfer must come from the heartbeat-timeout + cleanup-cron chain.
//
// Scenario A: crash + quick restart inside the heartbeat window keeps the
//   returning host's ownership and seat.
// Scenario B: crash + no return. The cron sweeps the dead host offline and
//   promotes the guest; the former host later logs in and rejoins as a
//   guest, and the successor's broadcast reaches him.
//
// Pass --timed to skip the time simulation and wait out the real 60-second
// heartbeat timeout — one slow run that measures honest recovery latency.
const timed = process.argv.includes('--timed');

async function ok(request) {
    const result = await request;
    assert.equal(result.success, true, result.error);
    return result;
}

function next(socket, event = 'message', ms = 5000) {
    return once(socket, event, { signal: AbortSignal.timeout(ms) })
        .then(([raw]) => event === 'message' ? JSON.parse(raw) : raw);
}

export async function checkCrash(base, key, WebSocket, port, stack) {
    const client = new MultiplayerClient(key, { baseUrl: base + '/api' });
    const hostPlayer = await ok(client.players.register('Ash'));
    const guestPlayer = await ok(client.players.register('Rowan'));
    const host = hostPlayer.private_key;
    const guest = guestPlayer.private_key;
    const hostId = hostPlayer.player_id;
    const sockets = [];
    const timings = {};
    async function connect(player, ticket) {
        const auth = ticket ?? await ok(client.realtime.get(player));
        const socket = new WebSocket('ws://127.0.0.1:' + port, {
            headers: { 'X-Realtime-Token': auth.token }
        });
        sockets.push(socket);
        assert.equal((await next(socket)).type, 'connected');
        return socket;
    }
    async function send(socket, target) {
        const result = next(socket);
        socket.send(JSON.stringify({ type: 'send', target, command: 'probe', data: { turn: 1 } }));
        return result;
    }
    // The membership/host cache lives 1.5 s relay-side — retry until the
    // send converges instead of sleeping a fixed guess.
    async function sendUntil(socket, target, type = 'sent') {
        const deadline = Date.now() + 6000;
        let result;
        do {
            result = await send(socket, target);
            if (result.type === type) break;
            await delay(100);
        } while (Date.now() < deadline);
        return result;
    }
    try {
        const room = await ok(client.rooms.create(host, 'Crash', { maxPlayers: 2, hostSwitch: true, realtime: true }));
        await ok(client.rooms.join(guest, room.room_id));
        let hostSocket = await connect(host);
        const guestSocket = await connect(guest);
        const [firstBroadcast] = await Promise.all([send(hostSocket, 'others'), next(guestSocket)]);
        assert.equal(firstBroadcast.target_count, 1);
        console.log('PASS: crash probe room routes host broadcast to guest');

        // ── Scenario A: abrupt loss, quick restart inside the grace window ──
        const crashedA = Date.now();
        hostSocket.terminate(); // process death — no close frame, no REST leave
        await delay(300); // let the relay observe the drop before the restart races it
        await ok(client.players.login(host));
        const rejoin = await ok(client.rooms.join(host, room.room_id));
        assert.equal(rejoin.message, 'Already in the room');
        hostSocket = await connect(host);
        assert.equal((await ok(client.rooms.current(host))).room.is_host, true,
            'quick restart inside the heartbeat window must keep host ownership');
        const [resumed] = await Promise.all([sendUntil(hostSocket, 'others'), next(guestSocket)]);
        assert.equal(resumed.target_count, 1);
        timings.quickRestartMs = Date.now() - crashedA;
        console.log('PASS: crashed host restarting inside the grace window keeps ownership and broadcast');

        // ── Scenario B: abrupt loss, no return — timeout-driven transfer ──
        const crashedB = Date.now();
        hostSocket.terminate();
        // During the outage window the dead host is unreachable: the room
        // still names him host, but no live connection backs him.
        let orphaned;
        const orphanDeadline = Date.now() + 5000;
        do {
            orphaned = await send(guestSocket, 'host');
            if (orphaned.target_count === 0) break;
            await delay(100);
        } while (Date.now() < orphanDeadline);
        assert.equal(orphaned.target_count, 0,
            'messages to a crashed host must report zero deliveries, not a phantom success');
        console.log('PASS: outage window reports zero deliveries to the dead host');

        if (timed) {
            // Honest latency run: keep the guest alive like the demo does and
            // poll the cron on the production cadence until the sweep lands.
            const beat = setInterval(() => client.rooms.heartbeat(guest).catch(() => {}), 15000);
            try {
                const deadline = Date.now() + 180000;
                for (;;) {
                    await delay(20000); // production recommendation: every 1-2 minutes; 20 s keeps one run bounded
                    await stack.cron();
                    const current = await ok(client.rooms.current(guest));
                    if (current.room?.is_host) break;
                    assert.ok(Date.now() < deadline, 'cron never promoted the guest');
                }
            } finally { clearInterval(beat); }
        } else {
            // Accelerated: same production path, with the heartbeat timeout
            // simulated by backdating the dead host's rows.
            await stack.db.execute(
                'UPDATE game_players SET last_heartbeat = DATE_SUB(NOW(), INTERVAL 3 MINUTE) WHERE id = ?', [hostId]);
            await stack.db.execute(
                'UPDATE room_players SET last_heartbeat = DATE_SUB(NOW(), INTERVAL 3 MINUTE) WHERE player_id = ?', [hostId]);
            await stack.cron();
        }
        timings.crashToTransferMs = Date.now() - crashedB;
        const promoted = await ok(client.rooms.current(guest));
        assert.equal(promoted.room.is_host, true, 'cron must promote the surviving guest');
        const [hostRow] = await stack.db.execute(
            'SELECT is_host, is_online FROM room_players WHERE player_id = ?', [hostId]);
        assert.equal(!!hostRow[0]?.is_host, false, 'crashed host must lose ownership');
        assert.equal(!!hostRow[0]?.is_online, false, 'crashed host must be swept offline');
        console.log('PASS: timeout chain promotes the guest and sweeps the crashed host');

        // The former host restarts his game minutes later: login restores the
        // account, and the room must readmit him to his reserved seat — as a
        // guest, even though the room is still full on paper.
        await ok(client.players.login(host));
        // The reserved seat stays discoverable through /current: membership
        // exists, but the swept player is offline in it and no longer host.
        const seatView = await ok(client.rooms.current(host));
        assert.equal(seatView.in_room, true, 'the reserved seat must stay discoverable');
        assert.equal(seatView.room.is_online, false, 'the swept player must read as offline in his seat');
        assert.equal(seatView.room.is_host, false);
        const rejoined = await client.rooms.join(host, room.room_id);
        assert.equal(rejoined.success, true,
            'crashed host must rejoin his reserved seat in the full room, got: ' + rejoined.error);
        assert.equal((await ok(client.rooms.current(host))).room.is_host, false,
            'returning former host must stay demoted');
        const returnedSocket = await connect(host);
        // Relay membership cache convergence, then successor → returner delivery.
        const received = next(returnedSocket);
        const delivered = await sendUntil(guestSocket, 'others');
        assert.equal(delivered.target_count, 1);
        assert.equal((await received).command, 'probe');
        timings.transferToRoutedMs = Date.now() - crashedB;
        assert.equal((await send(returnedSocket, 'others')).type, 'error',
            'demoted former host must not broadcast');
        console.log('PASS: former host rejoins the full room as guest and receives successor broadcasts');

        // Seat reservation is per-player, not transferable: a genuinely new
        // player must still find the room full with both seats online.
        const ivy = await ok(client.players.register('Ivy'));
        const newcomer = await client.rooms.join(ivy.private_key, room.room_id);
        assert.equal(newcomer.success, false, 'a newcomer must not take a reserved seat');
        assert.match(newcomer.error, /full/i);
        console.log('PASS: newcomer is still rejected from the full room');

        await ok(client.rooms.stop(guest));
        console.log('crash recovery timings:', JSON.stringify(timings));
    } finally {
        for (const socket of sockets) socket.terminate();
    }
}
