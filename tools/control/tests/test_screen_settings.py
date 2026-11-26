import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-settings-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import appapi, journal
from panel.screens import settings

ROWS = [
    {"key": "claim_min_photos", "value": 1, "default": 1, "overridden": False, "updated_at": None},
    {"key": "score_factor", "value": 0.5, "default": 0.5, "overridden": True, "updated_at": "x"},
    {"key": "ai_enabled_flag", "value": True, "default": True, "overridden": False, "updated_at": None},
    {"key": "label_words", "value": ["a"], "default": ["a"], "overridden": False, "updated_at": None},
    {"key": "ai_provider_limits", "value": {"g": 1}, "default": {"g": 1}, "overridden": False, "updated_at": None},
    {"key": "site_name", "value": "x", "default": "x", "overridden": False, "updated_at": None},
    {"key": "api_token_ttl", "value": 5, "default": 5, "overridden": False, "updated_at": None},
]


class Fake:
    def __init__(self):
        self.calls = []
        self.fail = None

    def __call__(self, persona, method, path, body=None):
        self.calls.append((persona, method, path, body))
        if self.fail:
            raise self.fail
        if method == "GET":
            return ROWS
        return ROWS


class SettingsTests(unittest.TestCase):
    def setUp(self):
        self.fake = Fake()
        self.orig = appapi.as_persona
        appapi.as_persona = self.fake
        self.tmp = Path(tempfile.mkdtemp(prefix="settings-env-"))
        self.env = self.tmp / ".env"
        self.backups = self.tmp / "bk"

    def tearDown(self):
        appapi.as_persona = self.orig

    def test_rows(self):
        out = settings.get_rows()
        by = {r["key"]: r for r in out["rows"]}
        self.assertEqual(by["claim_min_photos"]["type"], "int")
        self.assertEqual(by["claim_min_photos"]["group"], "claim")
        self.assertEqual(by["score_factor"]["type"], "float")
        self.assertEqual(by["ai_enabled_flag"]["type"], "bool")
        self.assertEqual(by["label_words"]["type"], "list")
        self.assertEqual(by["ai_provider_limits"]["type"], "dict")
        self.assertEqual(by["site_name"]["type"], "str")

    def test_api_down(self):
        self.fake.fail = appapi.ApiError(500, "x")
        self.assertEqual(settings.get_rows()["error"], "HTTP 500")
        self.fake.fail = OSError("down")
        self.assertEqual(settings.get_rows()["error"], "api_down")

    def test_types(self):
        s = settings.set_value
        self.assertEqual(s({"key": "claim_min_photos", "value": "2"})["error"], "wrong_type")
        self.assertEqual(s({"key": "claim_min_photos", "value": True})["error"], "wrong_type")
        self.assertTrue(s({"key": "claim_min_photos", "value": 2})["ok"])
        self.assertTrue(s({"key": "score_factor", "value": 1})["ok"])
        self.assertTrue(s({"key": "score_factor", "value": 1.5})["ok"])
        self.assertEqual(s({"key": "score_factor", "value": "1"})["error"], "wrong_type")
        self.assertTrue(s({"key": "label_words", "value": ["b"]})["ok"])
        self.assertEqual(s({"key": "label_words", "value": {}})["error"], "wrong_type")
        self.assertTrue(s({"key": "ai_provider_limits", "value": {"a": 2}})["ok"])
        self.assertEqual(s({"key": "ai_provider_limits", "value": []})["error"], "wrong_type")
        self.assertTrue(s({"key": "ai_enabled_flag", "value": False})["ok"])
        self.assertEqual(s({"key": "ai_enabled_flag", "value": 0})["error"], "wrong_type")
        self.assertEqual(s({"key": "nope", "value": 1})["error"], "unknown_key")
        puts = [c for c in self.fake.calls if c[1] == "PUT"]
        self.assertEqual(puts[0][0], "admin")
        self.assertEqual(puts[0][2], "/api/v1/admin/settings/claim_min_photos")
        self.assertEqual(puts[0][3], {"value": 2})

    def test_journal_hides_secret_value(self):
        settings.set_value({"key": "api_token_ttl", "value": 987654})
        settings.set_value({"key": "claim_min_photos", "value": 3})
        text = journal.path().read_text()
        self.assertNotIn("987654", text)
        self.assertIn("api_token_ttl", text)
        self.assertIn("changed", text)

    def test_reset(self):
        out = settings.reset_value({"key": "claim_min_photos"})
        self.assertTrue(out["ok"])
        self.assertEqual(self.fake.calls[-1][1:3], ("DELETE", "/api/v1/admin/settings/claim_min_photos"))
        self.assertEqual(settings.reset_value({"key": "../x"})["error"], "bad_request")

    def test_env_get_no_values(self):
        self.env.write_text("SMS_PROVIDER=whatsapp\nAI_ENABLED=true\nJWT_SECRET=topsecret123\nEMPTY=\nDB_PASSWORD='hunter2'\n")
        out = settings.env_info(self.env)
        dump = json.dumps(out)
        for bad in ("topsecret123", "hunter2"):
            self.assertNotIn(bad, dump)
        names = {k["name"]: k["set"] for k in out["keys"]}
        self.assertTrue(names["JWT_SECRET"])
        self.assertFalse(names["EMPTY"])
        self.assertEqual(out["switches"], {"SMS_PROVIDER": "whatsapp", "AI_ENABLED": "true"})
        self.env.write_text("SMS_PROVIDER=weird\nAI_ENABLED=0\n")
        self.assertEqual(settings.env_info(self.env)["switches"], {"SMS_PROVIDER": "other", "AI_ENABLED": "false"})
        self.env.write_text("SMS_PROVIDER=console\n")
        self.assertEqual(settings.env_info(self.env)["switches"], {"SMS_PROVIDER": "console", "AI_ENABLED": "true"})

    def test_env_post_changes_one_line(self):
        before = "# c\nA=1\n\nSMS_PROVIDER=console  \nJWT_SECRET=s\nAI_ENABLED=true"
        self.env.write_text(before)
        out = settings.set_env(self.env, self.backups, {"name": "SMS_PROVIDER", "value": "whatsapp", "confirm": True})
        self.assertEqual(out, {"ok": True, "restart": ["api", "worker"]})
        self.assertEqual(self.env.read_text(), before.replace("SMS_PROVIDER=console  ", "SMS_PROVIDER=whatsapp"))
        out = settings.set_env(self.env, self.backups, {"name": "AI_ENABLED", "value": "false", "confirm": True})
        self.assertEqual(
            self.env.read_text(),
            before.replace("SMS_PROVIDER=console  ", "SMS_PROVIDER=whatsapp").replace("AI_ENABLED=true", "AI_ENABLED=false"),
        )
        self.assertIn("env SMS_PROVIDER", journal.path().read_text())

    def test_env_post_appends(self):
        self.env.write_text("A=1")
        settings.set_env(self.env, self.backups, {"name": "AI_ENABLED", "value": "true", "confirm": True})
        self.assertEqual(self.env.read_text(), "A=1\nAI_ENABLED=true\n")

    def test_env_post_refuses(self):
        self.env.write_text("A=1\n")
        for body in (
            {"name": "JWT_SECRET", "value": "x", "confirm": True},
            {"name": "SMS_PROVIDER", "value": "other", "confirm": True},
            {"name": "AI_ENABLED", "value": "yes", "confirm": True},
            {"name": "AI_ENABLED", "value": "true"},
            {"name": "AI_ENABLED", "value": "true", "confirm": "yes"},
        ):
            self.assertIn("error", settings.set_env(self.env, self.backups, body))
        self.assertEqual(self.env.read_text(), "A=1\n")
        self.assertFalse(self.backups.exists())

    def test_backups(self):
        self.env.write_text("AI_ENABLED=true\n")
        for i in range(13):
            settings.set_env(self.env, self.backups, {"name": "AI_ENABLED", "value": "false" if i % 2 == 0 else "true", "confirm": True})
        files = list(self.backups.glob("env-*"))
        self.assertEqual(len(files), 10)
        for f in files:
            self.assertEqual(stat.S_IMODE(f.stat().st_mode), 0o600)


if __name__ == "__main__":
    unittest.main()
