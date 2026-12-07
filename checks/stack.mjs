import { randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../multiplayer-api/', import.meta.url));
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const host = '127.0.0.1';

// Only import schema and fixtures into a container started by this run.
export async function startStack(store, wsPort, createHttp, handler, log) {
    const id = docker('run', '-d', '--rm', '--tmpfs', '/var/lib/mysql',
        '-p', host + '::3306', '-e', 'MARIADB_RANDOM_ROOT_PASSWORD=1',
        '-e', 'MARIADB_DATABASE=test_multiplayer', '-e', 'MARIADB_USER=test',
        '-e', 'MARIADB_PASSWORD=test', 'mariadb:11');
    let php, db, internal;
    async function close() {
        php?.kill();
        internal?.close();
        try { await db?.end(); }
        finally { docker('rm', '-f', id); }
    }
    try {
        const port = Number(docker('port', id, '3306/tcp').split(':').pop());
        const sql = ['database/schema.sql', 'tests/fixtures/seed.sql']
            .map(path => readFileSync(root + path, 'utf8')).join('\n');
        for (let attempt = 0; ; attempt++) {
            try {
                execFileSync('docker', ['exec', id, 'mariadb', '-h127.0.0.1', '-utest', '-ptest',
                    'test_multiplayer', '-e', 'SELECT 1'], { stdio: 'ignore' });
                break;
            } catch (error) {
                if (attempt >= 60) throw error;
                await delay(500);
            }
        }
        execFileSync('docker', ['exec', '-i', id, 'mariadb', '-utest', '-ptest', 'test_multiplayer'], { input: sql });
        db = store.createPool({ db: { host, port, user: 'test', password: 'test', database: 'test_multiplayer' } });
        const internalToken = randomBytes(24).toString('hex');
        internal = createHttp({ db, config: { internalToken }, log, wsHandler: handler });
        internal.listen(0, host);
        await once(internal, 'listening');
        const listener = createServer().listen(0, host);
        await once(listener, 'listening');
        const address = host + ':' + listener.address().port;
        await new Promise(resolve => listener.close(resolve));
        const base = 'http://' + address;
        php = spawn('php', ['-d', 'variables_order=EGPCS', '-S', address, '-t', 'public_html', 'tests/router.php'], {
            cwd: root, stdio: 'ignore', env: { ...process.env,
                DB_HOST: host + ';port=' + port, DB_USER: 'test', DB_PASS: 'test', DB_NAME: 'test_multiplayer',
                BASE_URL: base, CENTRAL_API_URL: '', NODE_REGION: 'eu', TOKEN_PEPPER: '',
                REALTIME_PUBLIC_HOST: host, REALTIME_PUBLIC_PORT: String(wsPort), REALTIME_PUBLIC_PROTOCOL: 'ws',
                REALTIME_INTERNAL_URL: 'http://' + host + ':' + internal.address().port, REALTIME_INTERNAL_TOKEN: internalToken
            }
        });
        let failure;
        php.on('error', error => { failure = error; });
        for (let attempt = 0; ; attempt++) {
            if (failure) throw failure;
            if (php.exitCode !== null || attempt > 50) throw Error('Local PHP server did not start');
            const response = await fetch(base + '/api/discover.php').catch(() => null);
            if (response) {
                if (!response.ok) throw Error('PHP discovery failed: ' + response.status);
                break;
            }
            await delay(100);
        }
        // Run one pass of the real cleanup cron against the same disposable
        // database and internal relay endpoint. Host-crash recovery depends
        // on this sweeper — production runs it every 1-2 minutes.
        function cron() {
            return execFileSync('php', ['-d', 'variables_order=EGPCS', 'cron/cleanup.php'], {
                cwd: root, encoding: 'utf8', env: { ...process.env,
                    DB_HOST: host + ';port=' + port, DB_USER: 'test', DB_PASS: 'test', DB_NAME: 'test_multiplayer',
                    BASE_URL: base, CENTRAL_API_URL: '', NODE_REGION: 'eu', TOKEN_PEPPER: '',
                    REALTIME_PUBLIC_HOST: host, REALTIME_PUBLIC_PORT: String(wsPort), REALTIME_PUBLIC_PROTOCOL: 'ws',
                    REALTIME_INTERNAL_URL: 'http://' + host + ':' + internal.address().port, REALTIME_INTERNAL_TOKEN: internalToken
                }
            });
        }
        return { base, db, close, cron };
    } catch (error) {
        await close();
        throw error;
    }
}
