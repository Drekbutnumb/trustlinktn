import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

TMP = tempfile.mkdtemp(prefix="panel-test-")
os.environ["TRUSTLINK_PANEL_VAR"] = TMP
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import checks, config, journal, procs, system
from panel.config import Piece

GB = 1024**3


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Warnings(unittest.TestCase):
    def base(self, **pieces) -> dict:
        all_pieces = {k: {"state": "running", "wanted": True} for k in ("postgres", "redis", "storage", "api", "worker", "website")}
        all_pieces.update(pieces)
        return {"pieces": all_pieces, "docker_awake": True, "disk_free": 100 * GB, "mem_available": 8 * GB}

    def ids(self, facts: dict) -> list[str]:
        return [w["id"] for w in checks.warnings(facts)]

    def test_all_green_has_no_warning(self):
        self.assertEqual(self.ids(self.base()), [])

    def test_crashed_piece_offers_restart(self):
        facts = self.base(worker={"state": "error", "reason": "exit", "exit": 1, "wanted": True})
        w = next(x for x in checks.warnings(facts) if x["id"] == "crashed:worker")
        self.assertEqual(w["level"], "error")
        self.assertEqual((w["fix"]["action"], w["fix"]["arg"]), ("restart", "worker"))
        self.assertIn("code 1", w["text"]["fr"])

    def test_docker_asleep_while_api_wanted(self):
        facts = self.base(postgres={"state": "stopped"}, redis={"state": "stopped"}, storage={"state": "stopped"})
        facts["docker_awake"] = False
        self.assertEqual(self.ids(facts), ["docker_asleep"])

    def test_one_service_down(self):
        facts = self.base(postgres={"state": "stopped"})
        w = checks.warnings(facts)[0]
        self.assertEqual(w["id"], "services_down")
        self.assertEqual(w["fix"]["action"], "start_services")

    def test_port_taken_by_own_process_can_be_freed_after_confirm(self):
        facts = self.base(website={"state": "external", "owner": {"name": "python3", "pid": 42, "own": True}})
        w = next(x for x in checks.warnings(facts) if x["id"] == "port_busy:3000")
        self.assertEqual(w["fix"]["action"], "free_port")
        self.assertIsNotNone(w["fix"]["confirm"])

    def test_port_taken_by_other_user_has_no_fix(self):
        facts = self.base(website={"state": "external", "owner": {"name": "nginx", "pid": 7, "own": False}})
        w = next(x for x in checks.warnings(facts) if x["id"] == "port_busy:3000")
        self.assertIsNone(w["fix"])

    def test_migrations_behind(self):
        facts = self.base()
        facts["migrations"] = {"behind": 2, "current": "0067", "heads": ["0069"]}
        w = checks.warnings(facts)[0]
        self.assertEqual((w["id"], w["fix"]["action"]), ("migrations_behind", "migrate"))

    def test_jobs_waiting_without_worker(self):
        facts = self.base(worker={"state": "stopped", "wanted": False})
        facts["outbox"] = {"pending": 3, "failed": 0}
        self.assertIn("worker_jobs_waiting", self.ids(facts))
        facts["pieces"]["worker"]["state"] = "running"
        self.assertNotIn("worker_jobs_waiting", self.ids(facts))

    def test_low_disk_and_ram(self):
        facts = self.base()
        facts["disk_free"] = 2 * GB
        facts["mem_available"] = 0.5 * GB
        self.assertEqual(set(self.ids(facts)), {"low_disk", "low_ram"})

    def test_e2e_build_is_an_error(self):
        facts = self.base()
        facts["build"] = {"stale": True, "e2e": True}
        self.assertEqual(checks.warnings(facts)[0]["id"], "e2e_build")

    def test_errors_come_first(self):
        facts = self.base(worker={"state": "error", "reason": "exit", "exit": 2, "wanted": True})
        facts["snapshot"] = {"exists": False}
        levels = [w["level"] for w in checks.warnings(facts)]
        self.assertEqual(levels, sorted(levels, key={"error": 0, "warn": 1, "info": 2}.get))


class Processes(unittest.TestCase):
    def setUp(self):
        self.port = free_port()
        self.piece = Piece("testpiece", "proc", {"fr": "Test", "en": "Test"}, self.port)
        config.BY_KEY["testpiece"] = self.piece
        procs.BY_KEY["testpiece"] = self.piece
        self.m = procs.Manager({})
        script = f"import socket,time; s=socket.socket(); s.bind(('127.0.0.1',{self.port})); s.listen(); print('ready', flush=True); time.sleep(60)"
        self.m.command = lambda key: ([sys.executable, "-c", script], {})

    def tearDown(self):
        self.m.stop("testpiece", timeout=5)
        config.BY_KEY.pop("testpiece", None)

    def wait_port(self) -> bool:
        for _ in range(50):
            if system.port_open(self.port):
                return True
            time.sleep(0.1)
        return False

    def test_start_stop_and_log(self):
        res = self.m.start("testpiece")
        self.assertTrue(res["ok"])
        self.assertTrue(self.wait_port())
        self.assertEqual(self.m.alive("testpiece"), res["pid"])
        self.assertTrue(self.m.start("testpiece").get("already"))
        time.sleep(0.3)
        self.assertIn("ready", self.m.log_text("testpiece"))
        self.assertTrue(self.m.log_text("testpiece").startswith(procs.MARK))
        self.m.stop("testpiece", timeout=5)
        self.assertIsNone(self.m.alive("testpiece"))
        self.assertFalse(self.m.record("testpiece")["wanted"])

    def test_adoption_after_panel_restart(self):
        pid = self.m.start("testpiece")["pid"]
        again = procs.Manager({})
        self.assertEqual(again.alive("testpiece"), pid)

    def test_busy_port_is_refused_and_not_killed(self):
        holder = socket.socket()
        holder.bind(("127.0.0.1", self.port))
        holder.listen()
        try:
            with self.assertRaises(procs.PortBusyError) as ctx:
                self.m.start("testpiece")
            self.assertEqual(ctx.exception.port, self.port)
        finally:
            holder.close()

    def test_crash_is_recorded(self):
        self.m.command = lambda key: ([sys.executable, "-c", "import sys; sys.exit(3)"], {})
        self.m.start("testpiece")
        for _ in range(50):
            if self.m.record("testpiece").get("exit") is not None:
                break
            time.sleep(0.1)
        self.assertEqual(self.m.record("testpiece")["exit"], 3)
        self.assertTrue(any(e["action"] == "testpiece stopped by itself" for e in journal.tail(20)))

    def test_log_since_returns_only_new_text(self):
        procs.log_path("testpiece").write_text("one\n")
        text, offset = self.m.log_since("testpiece", 0)
        self.assertEqual(text, "one\n")
        with procs.log_path("testpiece").open("a") as f:
            f.write("two\n")
        text, _ = self.m.log_since("testpiece", offset)
        self.assertEqual(text, "two\n")


class FakeMonitor:
    def __init__(self):
        self.calls = []
        from panel.monitor import Settings

        self.settings = Settings(Path(TMP) / "settings-test.json")

    def snapshot(self):
        return {"pieces": [], "warnings": []}

    def action(self, key, action):
        self.calls.append((key, action))
        return {"ok": True}

    def log_tail(self, key, offset):
        return {"text": "", "offset": 0, "replace": True}


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from panel import server

        cls.monitor = FakeMonitor()
        server.Handler.monitor = cls.monitor
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def call(self, path, method="GET", host=f"127.0.0.1:{config.PORT}", panel_header=True, body=None):
        headers = {"Host": host}
        data = None
        if method == "POST":
            data = json.dumps(body or {}).encode()
            headers["Content-Type"] = "application/json"
            if panel_header:
                headers["X-Panel"] = "1"
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read()

    def test_page_and_state(self):
        self.assertEqual(self.call("/")[0], 200)
        self.assertEqual(json.loads(self.call("/api/state")[1]), {"pieces": [], "warnings": []})

    def test_foreign_host_is_refused(self):
        self.assertEqual(self.call("/api/state", host="evil.example:9000")[0], 403)

    def test_post_needs_panel_header(self):
        self.assertEqual(self.call("/api/piece/api/stop", "POST", panel_header=False)[0], 403)
        self.assertNotIn(("api", "stop"), self.monitor.calls)

    def test_piece_action(self):
        self.assertEqual(self.call("/api/piece/worker/restart", "POST")[0], 200)
        self.assertIn(("worker", "restart"), self.monitor.calls)

    def test_unknown_piece_and_path_traversal(self):
        self.assertEqual(self.call("/api/piece/nope/start", "POST")[0], 404)
        status, body = self.call("/../../../etc/passwd")
        self.assertEqual(status, 200)
        self.assertIn(b"<!doctype html>", body)

    def test_settings_accept_only_known_values(self):
        _, body = self.call("/api/settings", "POST", body={"website_mode": "dev", "evil": 1, "api_reload": "yes"})
        data = json.loads(body)
        self.assertEqual(data["settings"]["website_mode"], "dev")
        self.assertNotIn("evil", data["settings"])
        self.assertFalse(data["settings"]["api_reload"])


class Helpers(unittest.TestCase):
    def test_clean_removes_colours_and_keys(self):
        from panel.monitor import clean

        self.assertEqual(clean("\x1b[31mred\x1b[0m https://x/?key=SECRET123&a=1"), "red https://x/?key=***&a=1")

    def test_env_reader_ignores_comments(self):
        p = Path(TMP) / "env-test"
        p.write_text("# c\nA=1\nB='two'\n\nbad line\n")
        self.assertEqual(system.read_env(p), {"A": "1", "B": "two"})

    def test_migration_heads_of_the_real_repo(self):
        heads = system.migration_heads()
        self.assertEqual(len(heads), 1)


if __name__ == "__main__":
    unittest.main()
