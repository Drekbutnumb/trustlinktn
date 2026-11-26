import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-stage-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import config, ribbon, stage

ROLES = {"u-store": "store", "u-buyer": "buyer", "u-mod": "moderator"}


class Ribbon(unittest.TestCase):
    def test_notification_to_the_store_reads_in_plain_french_and_targets_it(self):
        ev = ribbon.parse("n|100.5|u-store|claim.approved", ROLES)
        self.assertEqual(ev[0]["text"]["fr"], "Boutique notifiée : litige approuvé et publié")
        self.assertEqual(ev[0]["to"], "store")

    def test_buyer_gets_masculine_wording(self):
        ev = ribbon.parse("n|1|u-buyer|claim.evidence_requested", ROLES)
        self.assertEqual(ev[0]["text"]["fr"], "Acheteur notifié : le modérateur demande plus de preuves")

    def test_moderator_action_and_worker_steps(self):
        rows = "a|1|u-mod|claim.approve\nq|2||claim.submitted\ns|3||evidence.uploaded"
        texts = [e["text"]["fr"] for e in ribbon.parse(rows, ROLES)]
        self.assertEqual(
            texts,
            [
                "Modérateur : litige approuvé",
                "Système : nouveau litige déposé : vérifications des preuves en file",
                "Worker : preuve en cours de traitement (date, texte, produit)",
            ],
        )

    def test_people_outside_the_cast_are_hidden_by_default(self):
        self.assertEqual(ribbon.parse("n|1|u-other|order.placed", ROLES), [])
        self.assertEqual(ribbon.parse("n|1|u-other|order.placed", ROLES, only_cast=False)[0]["role"], "other")

    def test_unknown_technical_actions_and_noise_are_skipped(self):
        rows = "a|1||staff.create\nq|2||image.index\ns|3||notification.deliver\nbad line"
        self.assertEqual(ribbon.parse(rows, ROLES), [])

    def test_unknown_notification_kind_shows_no_raw_code(self):
        ev = ribbon.parse("n|1|u-buyer|some.new_kind", ROLES)
        self.assertNotIn("some.new_kind", ev[0]["text"]["fr"])

    def test_query_has_only_reads(self):
        q = ribbon.query(1000.0).upper()
        for word in ("INSERT", "UPDATE", "DELETE", "DROP", "ALTER"):
            self.assertNotIn(word, q)


class Monitors(unittest.TestCase):
    def test_one_screen(self):
        m = stage.monitors("Monitors: 1\n 0: +*eDP-1 3840/300x2400/190+0+0  eDP-1\n")
        self.assertEqual(m, [{"name": "eDP-1", "w": 3840, "h": 2400, "x": 0, "y": 0, "primary": True}])

    def test_projector_is_not_primary(self):
        m = stage.monitors("Monitors: 2\n 0: +*eDP-1 3840/300x2400/190+0+0  eDP-1\n 1: +HDMI-1 1920/510x1080/290+3840+0  HDMI-1\n")
        self.assertEqual([(x["name"], x["primary"], x["x"]) for x in m], [("eDP-1", True, 0), ("HDMI-1", False, 3840)])


class Cast(unittest.TestCase):
    def test_urls_carry_the_token_and_first_pages(self):
        urls = stage.actor_urls({"buyer": "buyer_amira", "store": "chic_owner", "moderator": "moderator"})
        self.assertIn("127.0.0.1:9101/__panel/login?key=chic_owner&next=/dashboard/today&t=", urls["store"]["login"])
        self.assertIn("next=/moderation/claims", urls["moderator"]["login"])
        self.assertTrue(urls["store"]["login"].endswith(stage.relay.TOKEN))


class StageServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from panel import server

        stage._personas = (1e18, [{"key": "chic_owner", "label": "Chic", "kind": "store", "role": "user", "user_id": "u1"}])
        server.Handler.monitor = None
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def post(self, path, body):
        req = urllib.request.Request(
            self.base + path,
            data=json.dumps(body).encode(),
            headers={"Host": f"127.0.0.1:{config.PORT}", "X-Panel": "1", "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.loads(r.read())

    def get(self, path):
        req = urllib.request.Request(self.base + path, headers={"Host": f"127.0.0.1:{config.PORT}"})
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.loads(r.read())

    def test_cast_accepts_only_known_personas(self):
        self.post("/api/stage/cast", {"cast": {"store": "chic_owner", "buyer": "not_a_persona"}, "name": "Jury"})
        data = stage.load()
        self.assertEqual(data["cast"]["store"], "chic_owner")
        self.assertEqual(data["cast"]["buyer"], stage.DEFAULT_CAST["buyer"])
        self.assertIn("Jury", data["casts"])

    def test_remote_commands_queue_in_order(self):
        start = self.get("/api/stage/remote")["seq"]
        self.post("/api/stage/remote", {"type": "focus", "n": 2})
        self.post("/api/stage/remote", {"type": "bar", "hidden": True})
        items = self.get(f"/api/stage/remote?after={start}")["items"]
        self.assertEqual([(i["type"], i["n"], i["hidden"]) for i in items], [("focus", 2, None), ("bar", None, True)])
        self.assertFalse(self.post("/api/stage/remote", {"type": "rm -rf"})["ok"])


if __name__ == "__main__":
    unittest.main()
