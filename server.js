import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const sdk = resolve(process.env.SDK_SRC || '../multiplayer-api/sdks/javascript/src');
await readFile(resolve(sdk, 'index.js'));
const routes = new Map([['/', 'browser/index.html'], ['/app.js', 'browser/app.js'],
    ['/game.js', 'browser/game.js'], ['/style.css', 'browser/style.css']]);
for (const name of ['index', 'client', 'services', 'regions', 'errors', 'realtime']) {
    routes.set('/sdk/' + name + '.js', resolve(sdk, name + '.js'));
}
const server = createServer(async (req, res) => {
    const file = routes.get(req.url);
    if (!file) return res.writeHead(404).end();
    try {
        const body = await readFile(file);
        const mime = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
        res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8', 'Cache-Control': 'no-store' }).end(body);
    } catch {
        res.writeHead(500).end('Check the SDK source directory.');
    }
});
server.listen(Number(process.env.DEMO_PORT ?? 4173), '127.0.0.1', () => {
    console.log('http://127.0.0.1:' + server.address().port);
});
