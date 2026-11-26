import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-accounts-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import appapi
from panel.screens import accounts

PHONE = "+21655512345"
MAIL = "secret.person@demo.trustlink.test"

PERSONAS = [
    {
        "key": "buyer_a",
        "label": "A",
        "kind": "buyer",
        "role": "user",
        "phone": PHONE,
        "email": MAIL,
        "can_sign_in": True,
        "account": {"user_id": "1"},
    },
    {"key": "num_x", "label": "X", "kind": "number", "role": "user", "phone": PHONE, "email": MAIL, "can_sign_in": False, "account": None},
    {
        "key": "admin",
        "label": "Adm",
        "kind": "moderator",
        "role": "admin",
        "phone": "",
        "email": MAIL,
        "can_sign_in": True,
        "account": {"user_id": "2"},
    },
]


class Fake:
    def __init__(self, down=False):
        self.down = down
        self.calls = []

    def __call__(self, method, path, body=None, **kw):
        self.calls.append(path)
        if self.down:
            raise OSError("down")
        if path == "/api/v1/dev/personas":
            return PERSONAS
        return [{"at": "t", "channel": "sms", "text": "code 1", "to": PHONE}]


class AccountsTest(unittest.TestCase):
    def setUp(self):
        self.orig = appapi.call

    def tearDown(self):
        appapi.call = self.orig

    def test_no_private_fields(self):
        appapi.call = Fake()
        out = accounts.get(None, "/api/accounts", {})
        text = json.dumps(out)
        self.assertNotIn(PHONE, text)
        self.assertNotIn(MAIL, text)
        self.assertEqual(len(out), 3)

    def test_open_url_only_when_can_sign_in(self):
        appapi.call = Fake()
        rows = {r["key"]: r for r in accounts.get(None, "/api/accounts", {})}
        self.assertTrue(rows["buyer_a"]["open_url"])
        self.assertIsNone(rows["num_x"]["open_url"])
        self.assertFalse(rows["num_x"]["has_account"])
        self.assertTrue(rows["admin"]["staff"])

    def test_inbox_unknown_key(self):
        f = Fake()
        appapi.call = f
        out = accounts.get(None, "/api/accounts/inbox", {"key": ["nope"]})
        self.assertEqual(out, {"error": "unknown_persona"})
        self.assertFalse(any("inbox" in c for c in f.calls))

    def test_inbox_clamps_and_drops_to(self):
        f = Fake()
        appapi.call = f
        out = accounts.get(None, "/api/accounts/inbox", {"key": ["buyer_a"], "limit": ["999"]})
        self.assertNotIn(PHONE, json.dumps(out))
        self.assertIn("limit=20", f.calls[-1])
        accounts.get(None, "/api/accounts/inbox", {"key": ["buyer_a"], "limit": ["0"]})
        self.assertIn("limit=1", f.calls[-1])
        accounts.get(None, "/api/accounts/inbox", {"key": ["buyer_a"], "limit": ["x"]})
        self.assertIn("limit=5", f.calls[-1])

    def test_api_down(self):
        appapi.call = Fake(down=True)
        self.assertEqual(accounts.get(None, "/api/accounts", {}), {"error": "api_down"})
        self.assertEqual(accounts.get(None, "/api/accounts/inbox", {"key": ["admin"]}), {"error": "api_down"})


if __name__ == "__main__":
    unittest.main()
