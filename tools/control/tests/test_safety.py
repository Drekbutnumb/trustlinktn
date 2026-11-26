import os
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-safety-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import safety
from panel.screens import commit


class Pin(unittest.TestCase):
    def tearDown(self):
        data = safety.state()
        data["pin_hash"] = data["pin_salt"] = None
        data["freeze"] = False
        safety.save(data)
        safety.TOKENS.clear()

    def test_no_pin_means_open(self):
        self.assertTrue(safety.allowed("/api/fix", None))

    def test_pin_locks_actions_but_not_the_stage(self):
        res = safety.set_pin("4821")
        self.assertTrue(res["ok"])
        self.assertFalse(safety.allowed("/api/fix", None))
        self.assertFalse(safety.allowed("/api/fix", "made-up"))
        self.assertTrue(safety.allowed("/api/fix", res["token"]))
        self.assertTrue(safety.allowed("/api/stage/remote", None))
        self.assertTrue(safety.allowed("/api/safety/unlock", None))

    def test_wrong_pin_and_bad_pins(self):
        safety.set_pin("4821")
        self.assertFalse(safety.unlock("0000")["ok"])
        self.assertEqual(safety.set_pin("12", "4821")["error"], "bad_pin")
        self.assertEqual(safety.set_pin("5555", "0000")["error"], "wrong_pin")
        self.assertFalse(safety.clear_pin("0000")["ok"])
        self.assertTrue(safety.clear_pin("4821")["ok"])
        self.assertTrue(safety.allowed("/api/fix", None))

    def test_pin_is_stored_hashed(self):
        safety.set_pin("482193")
        raw = safety.path().read_text()
        self.assertNotIn("482193", raw)
        self.assertEqual(oct(safety.path().stat().st_mode & 0o777), "0o600")

    def test_lock_now_drops_tokens(self):
        token = safety.set_pin("4821")["token"]
        safety.lock_now()
        self.assertFalse(safety.allowed("/api/fix", token))


class Freeze(unittest.TestCase):
    def tearDown(self):
        safety.set_freeze(False)

    def test_freeze_refuses(self):
        self.assertIsNone(safety.refuse_if_frozen("x"))
        safety.set_freeze(True)
        self.assertEqual(safety.refuse_if_frozen("x")["error"], "frozen")
        self.assertEqual(commit.run({"message": "fix things"})["error"], "frozen")


class Commit(unittest.TestCase):
    def test_secret_files_are_never_committed(self):
        for path in (
            ".env",
            "backend/.env",
            ".env.local",
            "mobile/.env.local",
            "certs/server.pem",
            ".claude/settings.local.json",
            "x/google-credentials.json",
        ):
            self.assertTrue(commit.blocked(path), path)
        for path in (".env.example", "backend/app/main.py", "docs/env.md", "frontend/src/environment.ts"):
            self.assertFalse(commit.blocked(path), path)

    def test_checks_follow_the_parts_touched(self):
        names = [s["name"] for s in commit.checks_for(["frontend/src/a.tsx"], "quick")]
        self.assertEqual(names, ["website pnpm check"])
        names = [s["name"] for s in commit.checks_for(["backend/app/x.py", "mobile/src/y.ts"], "quick")]
        self.assertEqual(names, ["ruff check", "ruff format --check", "pytest (unit)", "phone app pnpm check"])
        full = [s["name"] for s in commit.checks_for(["README.md"], "full")]
        self.assertIn("pytest fast lane", full)
        lane = next(s for s in commit.checks_for(["README.md"], "full") if s["name"] == "pytest fast lane")
        self.assertEqual(lane["cmd"][0], "systemd-run")

    def test_message_is_required(self):
        self.assertEqual(commit.run({"message": ""})["error"], "message")
        self.assertEqual(commit.run({"message": "x"})["error"], "message")


if __name__ == "__main__":
    unittest.main()
