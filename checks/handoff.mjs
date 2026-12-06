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
    async function connect(player) {
        const auth = await ok(client.realtime.get(player));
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
        const successor = await connect(guest);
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
    } finally {
        for (const socket of sockets) socket.terminate();
    }
}
