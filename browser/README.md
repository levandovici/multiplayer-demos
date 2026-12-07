# Last Light

Two players alternate taking one or two lights from a row of seven. Whoever takes the last light wins.

## Run locally

Use Node.js 22.12 or newer. Keep this checkout beside multiplayer-api, or set SDK_SRC to the absolute path of the extracted JavaScript SDK src directory. No package installation is needed.

From the repository root, run

    npm test
    npm start

Open [Last Light](http://127.0.0.1:4173) in two tabs. The local server serves static files only. The browser contacts the live Michitai directory and the home node of your test game.

1. Create a test game with guest registration, realtime access and room names that allow Latin letters and spaces. Use only its public API token. Never enter a private or publisher key.
2. In the first tab enter the public token and a fresh guest name such as Maple. Leave Room ID blank and start.
3. In the second tab use the same token, a different fresh name such as Cedar, and the displayed room ID. Join. The host goes first.
4. Take two lights as host. Disconnect the guest using the button and reconnect in the same tab. The guest should still see five lights and have the next turn.
5. Take two as guest, one as host and two as guest. The guest wins. Leave in each tab to release room membership.

Guest registration creates real test accounts. A name conflict requires a new name. If joining fails, check the game token, room ID and available seats. If the relay fails, check the node's WebSocket availability and try Reconnect.

## Recovery and trust

The disconnect button closes the WebSocket while room heartbeats continue. Reconnect obtains a fresh relay token and exchanges move histories. Both tabs keep player credentials and moves in memory only. Refresh, fresh sign-in, expired rooms and host migration are outside this demo. Peers are trusted. Do not award persistent rewards from this client-side result.

The tests cover move validation and reconnect history rules. A live match requires a test game.

## Automated browser check

This optional maintainer check requires the adjacent multiplayer-api checkout, its realtime dependencies installed with npm ci in realtime/, and Microsoft Edge or a Chromium executable specified by BROWSER_PATH. Run these commands from the multiplayer-demos root.

    npm ci
    npm run test:browser

The check opens two isolated headless browser sessions. It uses the JavaScript SDK and a loopback instance of the real WebSocket handler with fixture REST responses and in-memory player records. No live credentials are needed. It verifies turn ownership, a planned disconnect, a dropped connection with a missed move, matching results after four turns, and both leave requests.

The test covers same-tab recovery while the host remains available. It does not exercise PHP, MySQL, live credentials, page refresh, host migration, or a relay restart.

## Full local integration

Run `npm run test:full` from the repository root after the automated browser setup above. Install the adjacent API checkout's Composer dependencies first. The full run also needs Docker with Linux containers, PHP 8.2?8.5 on PATH with pdo_mysql, mbstring, intl and openssl, and the mariadb:11 image (Docker can pull it on first use).

Each run creates an ephemeral MariaDB container with a loopback-only port, imports the API schema and test fixtures, and generates a game key. The runner starts PHP with the repository router, directs discovery to that server, and uses the actual relay handlers and database store. It removes the container and stops the local servers on normal completion or a test failure. No live account or production credentials are required.

The browser scenario checks a same-tab reconnect and a missed move. A separate two-player probe checks a direct room with host switching enabled. The host leaves, the existing guest becomes host, and the former host rejoins as a guest. The new host must deliver a broadcast after the relay's membership cache refreshes. The returning player cannot broadcast. With switching disabled, the room must close when its host leaves.

The direct-room probe opens two connections with the same guest ticket. Exactly one must remain open and receive the host broadcast. A separate waiting-lobby probe verifies that the successor can start the match, the returning former host receives HTTP 403 on start, and the resulting room preserves both roles. With switching disabled, the waiting lobby must close on host departure.

After a replacement, discard the old socket and reload current membership before issuing host commands. If the lobby has closed, create or join another one. A disconnect alone does not establish a change of host.

The crash probe in checks/crash.mjs terminates the host socket without a REST leave. A quick restart inside the heartbeat window keeps ownership and the reserved seat. When the host never returns, the probe backdates his heartbeats and runs the real cleanup cron: the sweeper marks him offline, promotes the surviving guest, and clears his host flag. His seat stays discoverable through /current (in_room with is_online false), he logs in, rejoins the still-full room as a guest, and receives the successor's broadcast. A newcomer is still rejected. Pass --timed to npm's runner or node checks/browser.mjs --full --timed to wait out the real 60-second heartbeat timeout instead of backdating: one measured run transferred ownership about 65 seconds after the crash (the timeout plus cron phase) and routed the returned player again within about 6 seconds of the transfer. Production adds the cron cadence, recommended at 1-2 minutes, so plan ownership recovery on a minutes scale. A machine crash that never closes TCP is only bounded by the relay's 60-second inactivity sweep; sends to such a zombie host report success but are lost, so authoritative moves need application-level acknowledgement. These checks still do not establish durable game snapshots: the service transfers ownership, but the game itself must persist and resync its state.
