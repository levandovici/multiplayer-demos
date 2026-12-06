# Multiplayer demos

Small playable examples for the Michitai Multiplayer API.

Keep multiplayer-demos and multiplayer-api side by side for the default SDK paths. Each project can be run independently.

| Project | Platform | What to try |
| --- | --- | --- |
| [Last Light](#last-light) | Browser | Play a two-player match and reconnect |
| [Room Radar](unity/README.md) | Unity 6 | Discover a game's region and browse open rooms |
| [Roster Draft](cpp/README.md) | C++17 | Pick two teams with offline name checks |
| [Room Watch](python/README.md) | Python | Host or join a room and monitor occupancy |

For a cross-platform walkthrough, start a Python host, find its room in Unity, then join from another Python terminal and refresh Unity. The full room should disappear from the list. Use only public game tokens with these demos.

## Last Light

Two players alternate taking one or two lights from a row of seven. Whoever takes the last light wins.

### Run locally

Use Node.js 22.12 or newer. Keep this checkout beside multiplayer-api, or set SDK_SRC to the absolute path of the extracted JavaScript SDK src directory. No package installation is needed.

    npm test
    npm start

Open http://127.0.0.1:4173 in two tabs. The local server serves static files only. The browser contacts the live Michitai directory and the home node of your test game.

1. Create a test game with guest registration, realtime access and room names that allow Latin letters and spaces. Use only its public API token. Never enter a private or publisher key.
2. In the first tab enter the public token and a fresh guest name such as Maple. Leave Room ID blank and start.
3. In the second tab use the same token, a different fresh name such as Cedar, and the displayed room ID. Join. The host goes first.
4. Take two lights as host. Disconnect the guest using the button and reconnect in the same tab. The guest should still see five lights and have the next turn.
5. Take two as guest, one as host and two as guest. The guest wins. Leave in each tab to release room membership.

Guest registration creates real test accounts. A name conflict requires a new name. If joining fails, check the game token, room ID and available seats. If the relay fails, check the node's WebSocket availability and try Reconnect.

### Recovery and trust

The disconnect button closes the WebSocket while room heartbeats continue. Reconnect obtains a fresh relay token and exchanges move histories. Both tabs keep player credentials and moves in memory only. Refresh, fresh sign-in, expired rooms and host migration are outside this demo. Peers are trusted. Do not award persistent rewards from this client-side result.

The tests cover move validation and reconnect history rules. A live match requires a test game.

## License

The original demo code and documentation in this repository are available under the [MIT License](LICENSE). Keep the copyright and permission notice when reusing the code.

The Michitai SDKs are separate dependencies covered by the [Michitai Service SDK License](https://api.michitai.com/SDK-LICENSE). Keep that license and the SDK copyright notices with any SDK copies you distribute as part of an application. The demo license grants no rights to the backend or hosted service.
