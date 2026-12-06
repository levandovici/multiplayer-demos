"""Host or join a two-seat room and report membership changes."""
import argparse
from getpass import getpass
from time import sleep

from multiplayer import Client


def checked(response):
    if not response.success:
        raise RuntimeError(response.error or "API request failed")
    return response


def watch(key, name, room_id="", wait=sleep):
    with Client(key) as directory:
        home = checked(directory.regions.resolve_game(key))
    if not home.node or not home.node.api_url:
        raise RuntimeError("No home node available for this game")
    with Client(key, base_url=home.node.api_url) as client:
        player = checked(client.players.register(name)).private_key
        if room_id:
            checked(client.rooms.join(player, room_id))
        else:
            room_id = checked(client.rooms.create(player, "Room Watch", max_players=2)).room_id
        try:
            print(f"{home.region} | Room {room_id} | Ctrl+C to leave", flush=True)
            previous = None
            while True:
                state = checked(client.rooms.get_current(player))
                if not state.in_room or not state.room:
                    print("Room closed")
                    return
                count = state.room.current_players
                if count != previous:
                    print(f"{count}/{state.room.max_players} players", flush=True)
                    previous = count
                wait(10)
                checked(client.rooms.heartbeat(player))
        finally:
            if not client.rooms.leave(player).success:
                print("Leave was not confirmed. The room may already be closed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name", help="New guest name")
    parser.add_argument("--join", default="", metavar="ROOM_ID")
    args = parser.parse_args()
    try:
        watch(getpass("Public game API token: ").strip(), args.name, args.join)
    except KeyboardInterrupt:
        print("Stopped")
    except (ValueError, RuntimeError) as error:
        parser.exit(1, f"{error}\n")
