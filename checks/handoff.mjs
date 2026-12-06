import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { MultiplayerClient } from '../../multiplayer-api/sdks/javascript/src/index.js';

async function ok(request) {
    const result = await request;
    assert.equal(result.success, true, result.error);
    return result;
}

function next(socket, event = 'message') {
    return once(socket, event, { signal: AbortSignal.timeout(5000) })
        .then(([raw]) => event === 'message' ? JSON.parse(raw) : raw);
}

export async function checkHandoff(base, key, WebSocket, port) {
    const client = new MultiplayerClient(key, { baseUrl: base + '/api' });
    const host = (await ok(client.players.register('Birch'))).private_key;
    const guest = (await ok(client.players.register('Elm'))).private_key;
    const sockets = [];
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
    try {
        const room = await ok(client.rooms.create(host, 'Switch', { maxPlayers: 2, hostSwitch: true, realtime: true }));
        await ok(client.rooms.join(guest, room.room_id));
        const oldHost = await connect(host);
        const ticket = await ok(client.realtime.get(guest));
        const contenders = await Promise.all([connect(guest, ticket), connect(guest, ticket)]);
        const timeout = Date.now() + 5000;
        while (contenders.every(s => s.readyState === WebSocket.OPEN) && Date.now() < timeout) {
            await delay(20);
        }
        const active = contenders.filter(s => s.readyState === WebSocket.OPEN);
        assert.equal(active.length, 1, 'overlapping logins must converge on one guest socket');
        const [successor] = active;
        const [broadcast, delivered] = await Promise.all([send(oldHost, 'others'), next(successor)]);
        assert.equal(broadcast.target_count, 1);
        assert.equal(delivered.command, 'probe');
        console.log('PASS: competing sockets converge on one guest receiving the host broadcast');
        assert.equal((await send(successor, 'others')).type, 'error');
        const closed = next(oldHost, 'close');
        await ok(client.rooms.leave(host));
        await closed;
        assert.equal((await ok(client.rooms.current(guest))).room.is_host, true);
        await ok(client.rooms.join(host, room.room_id));
        assert.equal((await ok(client.rooms.current(host))).room.is_host, false);
        const returned = await connect(host);
        assert.equal((await send(returned, 'others')).type, 'error');
        // Membership is cached for 1.5 seconds. Wait for the existing socket to converge.
        const deadline = Date.now() + 5000;
        const received = next(returned);
        let result;
        do {
            result = await send(successor, 'others');
            if (result.type === 'sent') break;
            await delay(100);
        } while (Date.now() < deadline);
        assert.equal(result.target_count, 1);
        assert.equal((await received).command, 'probe');
        await ok(client.rooms.stop(guest));
        assert.equal((await ok(client.rooms.current(host))).in_room, false);
        console.log('PASS: successor broadcasts, former host returns as guest and cannot broadcast');
        const fixed = await ok(client.rooms.create(host, 'Fixed', { maxPlayers: 2, hostSwitch: false }));
        await ok(client.rooms.join(guest, fixed.room_id));
        await ok(client.rooms.leave(host));
        assert.equal((await ok(client.rooms.current(guest))).in_room, false);
        console.log('PASS: host departure closes a room with switching disabled');
        const lobby = client.matchmaking;
        const waiting = await ok(lobby.create(host, 'Waiting', { maxPlayers: 2, hostSwitch: true }));
        await ok(lobby.join(guest, waiting.matchmaking_id));
        await ok(lobby.leave(host));
        assert.equal((await ok(lobby.current(guest))).matchmaking.is_host, true);
        await ok(lobby.join(host, waiting.matchmaking_id));
        assert.equal((await ok(lobby.current(host))).matchmaking.is_host, false);
        const rejected = await lobby.start(host);
        assert.equal(rejected.http_status, 403);
        const started = await ok(lobby.start(guest));
        const promoted = await ok(client.rooms.current(guest));
        const returning = await ok(client.rooms.current(host));
        assert.equal(promoted.room.room_id, started.room_id);
        assert.equal(returning.room.room_id, started.room_id);
        assert.equal(promoted.room.is_host, true);
        assert.equal(returning.room.is_host, false);
        await ok(client.rooms.stop(guest));
        console.log('PASS: waiting lobby transfers start permission and room ownership to the successor');

        const locked = await ok(lobby.create(host, 'Locked', { maxPlayers: 2, hostSwitch: false }));
        await ok(lobby.join(guest, locked.matchmaking_id));
        await ok(lobby.leave(host));
        assert.equal((await ok(lobby.current(guest))).in_matchmaking, false);
        console.log('PASS: waiting lobby closes on host departure with switching disabled');
    } finally {
        for (const socket of sockets) socket.terminate();
    }
}
