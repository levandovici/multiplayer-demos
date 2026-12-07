import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';

import { startStack } from './stack.mjs';

const full = process.argv.includes('--full');
const key = full ? randomBytes(18).toString('hex') : 'fixture';
let stack, room, connections = 0;
const relay = createRequire(new URL('../../multiplayer-api/realtime/package.json', import.meta.url));
const { WebSocketServer } = relay('ws');
const Registry = relay('./src/registry');
const Handler = relay('./src/ws');
const store = relay('./src/store');
const tickets = new Map();
const errors = [];
const log = { info() {}, warn() {}, error(message) { errors.push(message); } };
const handler = new Handler({ registry: new Registry(), config: { publicHost: 'localhost' }, log });
if (!full) Object.assign(store, {
    findPlayerByToken: async (_, ticket) => tickets.get(ticket),
    currentRoomId: async () => 'abc',
    isPlayerHost: async (_, id) => id === '1',
    hostPlayerIds: async () => new Set(['1']),
    markConnected: async () => true, markDisconnected: async () => {},
    touchActivity: async () => {}, invalidateToken: async () => {}
});

const browser = await chromium.launch(process.env.BROWSER_PATH
    ? { executablePath: process.env.BROWSER_PATH } : { channel: 'msedge' });
const ws = new WebSocketServer({ host: '127.0.0.1', port: 0 });
ws.on('connection', (socket, request) => {
    connections++;
    handler.handleConnection(socket, request);
});
const site = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, DEMO_PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit']
});
let origin;
const leaves = new Set();
async function openPlayer(id, name) {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin === origin) return route.continue();
        if (full) {
            if (url.href === 'https://api.michitai.com/api/discover.php') {
                const response = await route.fetch({ url: stack.base + url.pathname, maxRedirects: 0 });
                return route.fulfill({ response });
            }
            if (url.origin !== stack.base) return route.abort();
            return route.continue();
        }
        const reply = data => route.fulfill({ json: { success: true, ...data } });
        const headers = req.headers();
        if (headers['x-api-token'] !== 'fixture' || headers['x-api-private-token']) return route.abort();
        if (url.href === 'https://api.michitai.com/api/discover.php') {
            return reply({ region: 'local', node: { api_url: 'https://home.invalid/api' } });
        }
        if (url.origin !== 'https://home.invalid') return route.abort();
        const path = url.pathname;
        if (path === '/api/game_players.php/register' && req.postDataJSON().player_name === name)
            return reply({ private_key: 'player-' + id });
        if (headers['x-game-player-token'] !== 'player-' + id) return route.abort();
        if (id === 1 && path === '/api/game_room.php/create' &&
            req.postDataJSON().max_players === 2 && req.postDataJSON().realtime) return reply({ room_id: 'abc' });
        if (id === 2 && path === '/api/game_room.php/abc/join') return reply({ room_id: 'abc' });
        if (path === '/api/realtime.php/token') {
            const token = 'fixture-' + tickets.size;
            tickets.set(token, { id, game_player_id: id, game_room_id: 'abc', game_id: 1, player_name: name });
            return reply({ token, realtime_server: { protocol: 'ws', host: '127.0.0.1', port: ws.address().port } });
        }
        if (path === '/api/game_room.php/leave') { leaves.add(id); return reply({}); }
        if (path === '/api/game_room.php/heartbeat') return reply({});
        return route.abort();
    });
    await page.goto(origin);
    await page.fill('#key', key);
    await page.fill('#name', name);
    if (id === 2) await page.fill('#room', room);
    await page.click('form button');
    try {
        await page.getByText('Disconnect', { exact: true }).waitFor();
    } catch (error) {
        throw Error('Player ' + id + ': ' + await page.textContent('#status'), { cause: error });
    }
    if (id === 1) room = (await page.textContent('#details')).split(' / Room ')[1];
    return page;
}
const status = (page, text) => page.getByText(text, { exact: true }).waitFor();
try {
    origin = await Promise.race([
        once(site.stdout, 'data').then(([data]) => data.toString().trim()),
        once(site, 'exit').then(() => { throw Error('Demo server exited before startup'); })
    ]);
    if (full) {
        stack = await startStack(store, ws.address().port, relay('./src/http'), handler, log);
        handler.db = stack.db;
        await stack.db.execute('UPDATE api_keys SET api_key = ? WHERE id = 1', [key]);
        await store.provision(stack.db, log);
    }
    const host = await openPlayer(1, 'Maple');
    const guest = await openPlayer(2, 'Cedar');
    await status(host, 'Your turn.');
    assert.ok(await guest.isDisabled('#one'));
    await host.click('#two');
    await status(guest, 'Your turn.');
    await guest.click('#link');
    await status(host, 'Waiting for the other player...');
    await guest.click('#link');
    await status(guest, 'Your turn.');
    assert.equal(await guest.locator('#lights i:not(.off)').count(), 5);
    await guest.click('#two');
    await status(host, 'Your turn.');
    // No pause message. The host advances while the guest is offline.
    const guestConnection = [...handler.registry.connections.values()].find(c => c.playerName === 'Cedar');
    assert.ok(guestConnection, 'Guest connected to relay');
    guestConnection.ws.terminate();
    await status(guest, 'Disconnected. Reconnect in this tab.');
    await host.click('#one');
    assert.equal(await guest.locator('#lights i:not(.off)').count(), 3);
    await guest.click('#link');
    await status(guest, 'Your turn.');
    assert.equal(await guest.locator('#lights i:not(.off)').count(), 2);
    await guest.click('#two');
    await status(guest, 'You won!');
    await status(host, 'You lost.');
    assert.equal(connections, 4);
    for (const page of [guest, host]) {
        await page.click('#leave');
        await page.waitForSelector('#setup:visible');
    }
    if (full) {
        const [rows] = await stack.db.execute('SELECT COUNT(*) AS n FROM room_players WHERE room_id = ?', [room]);
        assert.equal(rows[0].n, 0);
        const { checkHandoff } = await import('./handoff.mjs');
        await checkHandoff(stack.base, key, relay('ws'), ws.address().port);
        const { checkCrash } = await import('./crash.mjs');
        await checkCrash(stack.base, key, relay('ws'), ws.address().port, stack);
    } else assert.equal(leaves.size, 2);
    assert.deepEqual(errors, []);
    console.log('PASS: two isolated sessions, graceful and abrupt reconnect, missed move restored, 4 turns, matching results, both leave');
} finally {
    await browser.close();
    for (const peer of ws.clients) peer.terminate();
    ws.close();
    site.kill();
    await stack?.close();
}
