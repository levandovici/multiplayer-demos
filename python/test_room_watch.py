import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from room_watch import watch


def reply(**data):
    return SimpleNamespace(text=json.dumps({"success": True, **data}))


class WatchTests(unittest.TestCase):
    @patch("requests.Session.request")
    def test_host_and_guest(self, request):
        for room_id in ("", "abc"):
            request.reset_mock()
            request.side_effect = [
                reply(region="eu", node={"api_url": "https://home.invalid/api"}),
                reply(private_key="guest-key"), reply(room_id="abc"),
                reply(in_room=True, room={"current_players": 1, "max_players": 2}),
                reply(), reply(in_room=True, room={"current_players": 2, "max_players": 2}),
                reply(),
            ]
            with patch("builtins.print") as output, self.assertRaises(KeyboardInterrupt):
                watch("game-key", "Maple", room_id, wait=unittest.mock.Mock(side_effect=[None, KeyboardInterrupt]))
            calls = request.call_args_list
            urls = [call.args[1] for call in calls]
            self.assertTrue(all(url.startswith("https://home.invalid/api/") for url in urls[1:]))
            self.assertTrue(urls[2].endswith("/join" if room_id else "/create"))
            self.assertTrue(urls[-1].endswith("/leave"))
            self.assertNotIn("guest-key", str(urls))
            output.assert_any_call("2/2 players", flush=True)

    @patch("requests.Session.request", return_value=reply(success=False, error="Unknown game"))
    def test_invalid_game_stops_before_registration(self, request):
        with self.assertRaisesRegex(RuntimeError, "Unknown game"):
            watch("bad", "Maple")
        request.assert_called_once()
