# Room Watch

Run a two-seat room from a terminal. Use Python 3.10+ with the sibling API checkout. From this directory, preferably in a virtual environment, run

    python -m pip install ../../multiplayer-api/sdks/python
    python -m unittest -v
    python room_watch.py Maple

Enter a test game's public token at the hidden prompt. The game must allow guest registration and room titles with spaces. Each run creates a guest, so choose fresh names. The host prints its region, room ID and occupancy. Before joining, try refreshing Unity Room Radar with the same game token.

In a second terminal with the same environment, replace ROOM_ID with the printed ID and enter the same public token.

    python room_watch.py Cedar --join ROOM_ID

Both terminals should show 2/2 within ten seconds. Stop the guest first with Ctrl+C and watch the host return to 1/2. Then stop the host. The script attempts to leave on exit. Guest accounts remain on the test game. The tests mock HTTP and require no credentials.
