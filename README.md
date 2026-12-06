# Michitai Multiplayer Demos

Play a two-player browser game, inspect live rooms in Unity, or build a terminal client with the Michitai Multiplayer SDKs. Each example runs independently.

## Choose a project

| Project | Requirements | What you can try |
| --- | --- | --- |
| [Last Light](browser/README.md) | Node.js 22.12+ and two browser tabs | Take turns over WebSocket and reconnect mid-match |
| [Room Radar](unity/README.md) | Unity 6 and Python for setup | Discover a game's region and browse open rooms |
| [Roster Draft](cpp/README.md) | CMake 3.20+ and C++17 | Draft two teams with offline name checks |
| [Room Watch](python/README.md) | Python 3.10+ | Host or join a room and monitor occupancy |

**No game token yet?** Start with Roster Draft. It runs offline with the C++ SDK headers.

## Set up the SDKs

Each project uses only its own SDK. The default paths assume this directory layout.

```text
workspace/
  multiplayer-api/sdks/
    javascript/src/
    cpp/include/
    python/
    unity/Multiplayer/
  multiplayer-demos/
```

If you have a standalone SDK download, point the demo at its extracted files.

| Project | How to use a standalone SDK |
| --- | --- |
| Browser | Set `SDK_SRC` to the absolute path of the JavaScript `src` folder before running `npm start`. |
| Unity | From `unity/`, run `python setup.py "/path/to/Multiplayer"` before opening Unity Hub. |
| C++ | From `cpp/`, run `cmake -S . -B build -DSDK_INCLUDE="/path/to/cpp/include"`. |
| Python | In a virtual environment, run `python -m pip install "/path/to/python"` using the directory containing `pyproject.toml`. |

## Play your first match

Enable guest registration and realtime rooms for a test game. Allow Latin letters and spaces in room names. From the repository root, run

```sh
npm test
npm start
```

Open [Last Light](http://127.0.0.1:4173) in two tabs. Use the same public game token and different guest names. Leave the first room ID blank to host, then copy the displayed ID into the second tab. The host goes first. Follow the [reconnect walkthrough](browser/README.md) to test recovery.

## Try Python and Unity together

1. Start [Room Watch](python/README.md) with `python room_watch.py Maple`. The host should see one of two seats occupied.
2. Open [Room Radar](unity/README.md) in Play Mode. Use the same game token and refresh. Match the room ID to the Python terminal.
3. In a second Python terminal, run `python room_watch.py Cedar --join ROOM_ID` with the host's room ID. Both terminals should show `2/2` within ten seconds.
4. Refresh Unity. The full room should disappear from the open-room list. Stop the guest with Ctrl+C, refresh to see the room again, then stop the host.

## Credentials and test data

Use only a test game's **public API token**. Keep private API keys, publisher credentials and player tokens out of source control, URLs and screenshots. Browser and Python sessions register real guest accounts. Leaving a room keeps those accounts, so use fresh names for later runs.

## License

The original demo code and documentation in this repository are available under the [MIT License](LICENSE). Keep the copyright and permission notice when reusing the code.

The Michitai SDKs are separate dependencies covered by the [Michitai Service SDK License](https://api.michitai.com/SDK-LICENSE). Keep that license and the SDK copyright notices with any SDK copies you distribute as part of an application. The demo license grants no rights to the backend or hosted service.
