import json
import os
import re
import sys
import tempfile
import time
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-support-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import changes, helpdocs, procs, report
from panel.config import DATA, ROOT

FIX_ACTIONS = {
    "start_services",
    "start",
    "restart",
    "free_port",
    "migrate",
    "expo_clear",
    "install_backend",
    "install_frontend",
    "install_mobile",
    "reverse",
    "snapshot",
    "report",
}
STEP_ACTIONS = FIX_ACTIONS | {"preset", "stop", "stop_all", "restore", "seed", "diagnose", "open_stage"}

SAMPLES = {
    "port-in-use-api": "ERROR:    [Errno 98] error while attempting to bind on address ('0.0.0.0', 8000): address already in use",
    "port-in-use-website": "Error: listen EADDRINUSE: address already in use :::3000",
    "postgres-unreachable": "OSError: Multiple exceptions: [Errno 111] Connect call failed ('127.0.0.1', 5432)",
    "redis-unreachable": "redis.exceptions.ConnectionError: Error 111 connecting to 127.0.0.1:6379. Connection refused.",
    "migration-missing-column": "asyncpg.exceptions.UndefinedColumnError: column products.shoe_size does not exist",
    "gemini-503": "gemini answered 503 UNAVAILABLE: The model is overloaded. Please try again later.",
    "ai-rate-limit-429": "groq call failed: 429 rate limit reached for model",
    "disk-full": "OSError: [Errno 28] No space left on device",
    "out-of-memory": "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory",
    "python-module-missing": "ModuleNotFoundError: No module named 'rapidocr'",
    "website-build-failed": "PANEL: the build failed, starting the last build",
    "docker-daemon-down": "Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?",
}

NORMAL = [
    'INFO:     127.0.0.1:48200 - "GET /health/live HTTP/1.1" 200 OK',
    'INFO:     127.0.0.1:48201 - "PUT /api/v1/me/store/orders/1/note HTTP/1.1" 403 Forbidden',
    'INFO:     127.0.0.1:48202 - "GET /api/v1/claims/abc HTTP/1.1" 404 Not Found',
    '{"event":"request","method":"POST","route":"POST /api/v1/auth/refresh","status":401,"ms":3.1}',
    "  ✓ Ready in 412ms",
    "12:00:01:   0.52s → process_evidence_job(evidence_id='x')",
    "Starting Metro Bundler",
    "Waiting on http://localhost:8081",
]


class ErrorGuide(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entries = json.loads((DATA / "errors.json").read_text(encoding="utf-8"))

    def test_shape_and_actions(self):
        ids = [e["id"] for e in self.entries]
        self.assertEqual(len(ids), len(set(ids)))
        for e in self.entries:
            self.assertEqual(set(e), {"id", "pieces", "match", "title", "means", "fix", "manual", "source"}, e["id"])
            re.compile(e["match"], re.IGNORECASE)
            self.assertNotRegex(e["match"], r"\(\?<|\(\?P|\(\?i")
            if e["fix"]:
                self.assertIn(e["fix"]["action"], FIX_ACTIONS, e["id"])
            for lang in ("fr", "en"):
                self.assertTrue(e["title"][lang] and e["means"][lang] and e["manual"][lang], e["id"])

    def test_realistic_lines_find_their_entry(self):
        for eid, line in SAMPLES.items():
            hits = [e["id"] for e in self.entries if re.search(e["match"], line, re.IGNORECASE)]
            self.assertIn(eid, hits, line)

    def test_normal_lines_match_nothing(self):
        for line in NORMAL:
            hits = [e["id"] for e in self.entries if re.search(e["match"], line, re.IGNORECASE)]
            self.assertEqual(hits, [], line)

    def test_sources_exist(self):
        for e in self.entries:
            if e["source"] != "brief":
                self.assertTrue((ROOT / e["source"]).exists(), e["source"])


class Recipes(unittest.TestCase):
    def test_actions_and_commands_are_real(self):
        recipes = json.loads((DATA / "recipes.json").read_text(encoding="utf-8"))
        corpus = "".join(
            p.read_text(encoding="utf-8")
            for p in [
                ROOT / "README.md",
                ROOT / "scripts" / "demo.sh",
                ROOT / "scripts" / "services.sh",
                Path(__file__).resolve().parents[2] / "atlas" / "how-to.md",
            ]
        )
        for r in recipes:
            for s in r["steps"]:
                if s["action"]:
                    self.assertIn(s["action"]["type"], STEP_ACTIONS, r["id"])
                cmd = s["command"]
                if not cmd or cmd.startswith("git "):
                    continue
                core = re.sub(r"^cd \w+ && ", "", cmd)
                self.assertTrue(
                    core.split(" &&")[0] in corpus
                    or core.split()[0] in ("scripts/demo.sh", "scripts/services.sh", "scripts/setup-linux.sh"),
                    cmd,
                )
                self.assertNotIn("--force", cmd)
                self.assertNotIn("reset --hard", cmd)

    def test_dangerous_steps_are_marked(self):
        for r in json.loads((DATA / "recipes.json").read_text(encoding="utf-8")):
            for s in r["steps"]:
                if s["action"] and s["action"]["type"] in ("restore", "seed"):
                    self.assertTrue(s["danger"], s["text"]["en"])


class Scrub(unittest.TestCase):
    def test_secrets_tokens_and_phones_are_hidden(self):
        text = "pw=hunter2secret Bearer abc.def.ghi https://x/?key=AIzaXYZ&a=1 call 98 100 200"
        out = report.scrub(text, ["hunter2secret"])
        for leaked in ("hunter2secret", "abc.def.ghi", "AIzaXYZ", "98 100 200"):
            self.assertNotIn(leaked, out)


class Docs(unittest.TestCase):
    def test_search_finds_the_readme_command(self):
        hits = helpdocs.search("alembic upgrade head")
        self.assertTrue(any(h["path"] == "README.md" for h in hits))

    def test_only_indexed_files_can_be_read(self):
        self.assertIsNone(helpdocs.doc_text("../.env"))
        self.assertIsNone(helpdocs.doc_text(".env"))
        self.assertIsNotNone(helpdocs.doc_text("README.md"))


class RecentLogs(unittest.TestCase):
    def test_only_recent_lines_and_not_seen_ones(self):
        m = procs.Manager({})
        path = procs.log_path("worker")
        path.write_text(procs.MARK + "start =====\nold error line\n")
        size_old = path.stat().st_size
        m.size_marks["worker"] = [(time.time() - 3600 + 60, size_old)]
        with path.open("a") as f:
            f.write("new error line\n")
        text = m.recent_text("worker", minutes=10)
        self.assertNotIn("old error line", text)
        self.assertIn("new error line", text)
        m.mark_seen("worker")
        self.assertEqual(m.recent_text("worker", minutes=10), "")


class Changes(unittest.TestCase):
    def base(self) -> dict:
        return {
            "at": 1.0,
            "branch": "main",
            "head": "abc",
            "dirty": ["a.py"],
            "migration": "0069",
            "settings": {"lookup_limit": "5"},
            "env": {"APP_ENV": "x1", "JWT_SECRET": "y1"},
            "locks": {"backend/uv.lock": "h1"},
        }

    def test_nothing_changed(self):
        self.assertEqual(changes.compare(self.base(), self.base())["items"], [])

    def test_each_kind_of_change_has_a_safe_undo_or_advice(self):
        now = self.base()
        now.update(
            branch="feature",
            dirty=["a.py", "b.py"],
            migration="0070",
            settings={"lookup_limit": "9"},
            env={"APP_ENV": "x2", "JWT_SECRET": "y1"},
            locks={"backend/uv.lock": "h2"},
        )
        items = {i["kind"]: i for i in changes.compare(self.base(), now)["items"]}
        self.assertEqual(set(items), {"branch", "files", "migration", "setting", "env", "packages"})
        self.assertEqual(items["files"]["detail"], ["b.py"])
        self.assertEqual(items["files"]["undo"]["action"], "stash")
        self.assertEqual(items["env"]["detail"], ["APP_ENV"])
        self.assertNotIn("x2", json.dumps(items["env"]))
        self.assertEqual(items["setting"]["undo"]["arg"], "lookup_limit")
        self.assertEqual(items["packages"]["undo"]["action"], "install_backend")

    def test_stash_never_takes_the_panel_itself(self):
        self.assertEqual(changes.stash(["tools/control/panel/x.py", "../etc/passwd", "/abs"])["error"], "no_files")

    def test_env_fingerprints_hide_values(self):
        fp = changes._fingerprint("my-secret-value")
        self.assertNotIn("my-secret", fp)
        self.assertEqual(fp, changes._fingerprint("my-secret-value"))


if __name__ == "__main__":
    unittest.main()
