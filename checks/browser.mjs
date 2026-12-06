import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

// Exercise the real SDK, WebSocket transport, room ACL and routing. Only
// persistence and PHP responses are fixtures in this isolated process.
const relay = createRequire(new URL('../../multiplayer-api/realtime/package.json', import.meta.url));
const { WebSocketServer } = relay('ws');
const Registry = relay('./src/registry');
const Handler = relay('./src/ws');
const store = relay('./src/store');
const tickets = new Map();
const errors = [];
const log = { info() {}, warn() {}, error(message) { errors.push(message); } };
const handler = new Handler({ registry: new Registry(), config: { publicHost: 'localhost' }, log });
Object.assign(store, {
    findPlayerByToken: async (_, ticket) => tickets.get(ticket),
    currentRoomId: async () => 'abc',
    isPlayerHost: async (_, id) => id === '1',
    hostPlayerIds: async () => new Set(['1']),
    markConnected: async () => {}, markDisconnected: async () => {},
    touchActivity: async () => {}, invalidateToken: async () => {}
});

const browser = await chromium.launch(process.env.BROWSER_PATH
    ? { executablePath: process.env.BROWSER_PATH } : { channel: 'msedge' });
const ws = new WebSocketServer({ host: '127.0.0.1', port: 0 });
ws.on('connection', (socket, request) => handler.handleConnection(socket, request));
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
    await page.fill('#key', 'fixture');
    await page.fill('#name', name);
    if (id === 2) await page.fill('#room', 'abc');
    await page.click('form button');
    await page.getByText('Disconnect', { exact: true }).waitFor();
    return page;
}
const status = (page, text) => page.getByText(text, { exact: true }).waitFor();
try {
    origin = await Promise.race([
        once(site.stdout, 'data').then(([data]) => data.toString().trim()),
        once(site, 'exit').then(() => { throw Error('Demo server exited before startup'); })
    ]);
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
    const guestId = handler.registry.playerConnections.get('2');
    handler.registry.get(guestId).ws.terminate();
    await status(guest, 'Disconnected. Reconnect in this tab.');
    await host.click('#one');
    assert.equal(await guest.locator('#lights i:not(.off)').count(), 3);
    await guest.click('#link');
    await status(guest, 'Your turn.');
    assert.equal(await guest.locator('#lights i:not(.off)').count(), 2);
    await guest.click('#two');
    await status(guest, 'You won!');
    await status(host, 'You lost.');
    assert.equal(tickets.size, 4);
    for (const page of [guest, host]) {
        await page.click('#leave');
        await page.waitForSelector('#setup:visible');
    }
    assert.equal(leaves.size, 2);
    assert.deepEqual(errors, []);
    console.log('PASS: two isolated sessions, graceful and abrupt reconnect, missed move restored, 4 turns, matching results, both leave');
} finally {
    await browser.close();
    for (const peer of ws.clients) peer.terminate();
    ws.close();
    site.kill();
}
