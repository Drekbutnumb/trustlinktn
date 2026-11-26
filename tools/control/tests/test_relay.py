import http.cookiejar
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-relay-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import relay, system


class CookieRules(unittest.TestCase):
    def test_only_this_actors_cookies_go_upstream_renamed(self):
        header = "tl_refresh=plain; tl_refresh__store=S; tl_refresh__moderator=M; NEXT_LOCALE__store=fr"
        self.assertEqual(relay.request_cookies(header, "store"), "tl_refresh=S; NEXT_LOCALE=fr")
        self.assertEqual(relay.request_cookies(header, "moderator"), "tl_refresh=M")
        self.assertIsNone(relay.request_cookies("tl_refresh=plain", "buyer"))

    def test_set_cookie_is_renamed_with_attributes_kept(self):
        line = "tl_refresh=abc; HttpOnly; Max-Age=100; Path=/api/v1/auth; SameSite=strict"
        self.assertEqual(
            relay.response_cookie(line, "store"), "tl_refresh__store=abc; HttpOnly; Max-Age=100; Path=/api/v1/auth; SameSite=strict"
        )

    def test_frame_ancestors_removed(self):
        self.assertEqual(
            relay.strip_frame_ancestors("default-src 'self'; frame-ancestors 'none'; img-src *"), "default-src 'self'; img-src *"
        )

    def test_next_must_be_a_local_path(self):
        self.assertEqual(relay.safe_next("//evil.example/x"), "/")
        self.assertEqual(relay.safe_next("https://evil.example"), "/")
        self.assertEqual(relay.safe_next("/dashboard/today"), "/dashboard/today")


def website_up() -> bool:
    return system.http_status("http://127.0.0.1:3000/api/v1/dev/personas", timeout=5) == 200


@unittest.skipUnless(website_up(), "website :3000 with demo tools is not running")
class ThreeSessionsStayApart(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servers = {}
        for actor in ("store", "moderator", "buyer"):
            handler = type(f"T_{actor}", (relay.RelayHandler,), {"actor": actor})
            httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
            handler.port = httpd.server_address[1]
            threading.Thread(target=httpd.serve_forever, daemon=True).start()
            cls.servers[actor] = httpd
        cls.jar = http.cookiejar.CookieJar()
        cls.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cls.jar))
        personas = json.loads(urllib.request.urlopen("http://127.0.0.1:3000/api/v1/dev/personas", timeout=10).read())
        cls.ids = {p["key"]: (p["account"] or {}).get("user_id") for p in personas}

    @classmethod
    def tearDownClass(cls):
        for s in cls.servers.values():
            s.shutdown()
            s.server_close()

    def origin(self, actor: str | None) -> str:
        return f"http://127.0.0.1:{self.servers[actor].server_address[1]}" if actor else "http://127.0.0.1:3000"

    def sign_in(self, actor: str, key: str) -> None:
        url = f"{self.origin(actor)}/__panel/login?key={key}&next=/&t={relay.TOKEN}"
        with self.opener.open(url, timeout=60) as r:
            self.assertEqual(r.status, 200)

    def me(self, actor: str | None) -> str:
        req = urllib.request.Request(f"{self.origin(actor)}/api/v1/auth/refresh", data=b"", method="POST", headers={"X-Client-Type": "web"})
        with self.opener.open(req, timeout=30) as r:
            token = json.loads(r.read())["access_token"]
        req = urllib.request.Request(f"{self.origin(actor)}/api/v1/me", headers={"Authorization": f"Bearer {token}"})
        with self.opener.open(req, timeout=30) as r:
            body = json.loads(r.read())
        return body.get("id") or body.get("user_id") or body.get("user", {}).get("id")

    def test_four_sessions_in_one_browser_jar(self):
        plain = urllib.request.Request(
            "http://127.0.0.1:3000/api/v1/dev/login-as",
            data=json.dumps({"key": "buyer_youssef"}).encode(),
            headers={"Content-Type": "application/json", "X-Client-Type": "web"},
        )
        self.opener.open(plain, timeout=60).read()
        self.sign_in("store", "chic_owner")
        self.sign_in("moderator", "moderator")
        self.sign_in("buyer", "buyer_amira")
        names = {c.name for c in self.jar}
        self.assertTrue({"tl_refresh", "tl_refresh__store", "tl_refresh__moderator", "tl_refresh__buyer"} <= names)
        seen = {}
        for actor, key in ((None, "buyer_youssef"), ("store", "chic_owner"), ("moderator", "moderator"), ("buyer", "buyer_amira")):
            seen[key] = self.me(actor)
            if self.ids.get(key):
                self.assertEqual(seen[key], self.ids[key], key)
        self.assertEqual(len(set(seen.values())), 4, seen)
        for actor, key in (("store", "chic_owner"), ("moderator", "moderator"), (None, "buyer_youssef")):
            self.assertEqual(self.me(actor), seen[key], f"{key} after a second refresh")

    def test_login_needs_the_panel_token(self):
        url = f"{self.origin('store')}/__panel/login?key=chic_owner&next=/&t=wrong"
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self.opener.open(url, timeout=10)
        self.assertEqual(ctx.exception.code, 403)
        ctx.exception.close()

    def test_pages_come_through_the_relay(self):
        with self.opener.open(f"{self.origin('store')}/", timeout=60) as r:
            self.assertEqual(r.status, 200)
            self.assertIn(b"<html", r.read(4000).lower())


if __name__ == "__main__":
    unittest.main()
