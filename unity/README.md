# Room Radar

A read-only Unity 6 room browser. From this folder, run the setup before opening the project.

    python setup.py

The script copies the sibling Unity SDK into ignored Assets/Multiplayer. To use a different SDK, pass the path to its Multiplayer folder containing Client.cs. It skips the optional Dvs module and its signing dependency.

1. Open this directory in Unity Hub with Unity 6000.6.8f1. Let Unity import the scripts.
2. Open a new empty scene and press Play. RoomRadar starts automatically. No prefab, scene wiring or saved credential is needed.
3. Enter the public API token of your test game and click Refresh rooms. Check the region and up to 20 open rooms with their seat counts and IDs.
4. Start [Room Watch](../python/README.md) in host mode using the same token. Refresh before the second player joins. Full rooms drop out of the open-room list.

If there are no results, check that the host is still connected, has a free seat and uses the same game. This sample uses the SDK's HTTP client and targets the desktop editor.
