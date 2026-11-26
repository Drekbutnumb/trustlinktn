import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-tests-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import config
from panel.screens import tests as screen

GIB = 1024**3


class FakeProc:
    def __init__(self, code=0, text="", log=None):
        self.pid = 999999
        self.code = code
        self.text = text
        self.log = log
        self.release = False

    def wait(self):
        deadline = time.time() + 5
        while not self.release and time.time() < deadline:
            time.sleep(0.01)
        return self.code

    def poll(self):
        return self.code if self.release else None


class FakeMonitor:
    def __init__(self, postgres="running"):
        self.fast = {"postgres": {"state": postgres}}


class Base(unittest.TestCase):
    def setUp(self):
        screen._current = None
        screen._history_file().unlink(missing_ok=True)
        self.procs = []
        self.mem = mock.patch.object(screen.system, "meminfo", return_value={"MemAvailable": 10 * GIB})
        self.mem.start()
        self.addCleanup(self.mem.stop)

    def launch(self, target, code=0, text="", monitor=None, path=None, hold=False):
        proc = FakeProc(code, text)
        proc.release = not hold
        calls = []

        def popen(cmd, **kw):
            calls.append((cmd, kw))
            kw["stdout"].write(text.encode())
            return proc

        with mock.patch.object(screen.subprocess, "Popen", popen):
            body = {"target": target}
            if path:
                body["path"] = path
            res = screen.post(monitor or FakeMonitor(), "/api/tests/run", body)
        self.procs.append(proc)
        return res, proc, calls

    def wait_idle(self):
        for _ in range(300):
            if screen._current is None:
                return
            time.sleep(0.01)
        self.fail("run did not finish")


class Commands(Base):
    def test_fast_lane_with_cap(self):
        cmd = screen.build_command(screen.BY_KEY["fast"])
        mb = 10 * 1024 - 700
        self.assertEqual(
            cmd,
            [
                "systemd-run",
                "--user",
                "--scope",
                "-q",
                "-p",
                f"MemoryMax={mb}M",
                "-p",
                "MemorySwapMax=4G",
                "uv",
                "run",
                "pytest",
                "-m",
                "integration and not ml and not browser and not video and not budget",
                "-n",
                "10",
            ],
        )

    def test_other_lanes(self):
        self.assertEqual(screen.build_command(screen.BY_KEY["ml"])[-5:], ["pytest", "-m", "integration and ml", "-n", "2"])
        self.assertEqual(screen.build_command(screen.BY_KEY["browser"])[-3:], ["integration and (browser or video or budget)", "-n", "2"])
        self.assertEqual(screen.build_command(screen.BY_KEY["unit"]), ["uv", "run", "pytest"])
        self.assertEqual(screen.build_command(screen.BY_KEY["ruff"]), ["uv", "run", "ruff", "check", "."])
        self.assertEqual(screen.build_command(screen.BY_KEY["web"]), ["pnpm", "check"])
        self.assertEqual(screen.build_command(screen.BY_KEY["mobile"]), ["pnpm", "check"])
        self.assertEqual(screen.build_command(screen.BY_KEY["panel"]), ["python3", "-m", "unittest", "discover", "-s", "tests"])
        self.assertEqual(screen.BY_KEY["panel"]["dir"], str(screen.config.PANEL))
        atlas = screen.build_command(screen.BY_KEY["atlas"])
        self.assertTrue(atlas[1].endswith("tools/atlas/build.py"))
        self.assertEqual(atlas[2:], ["--check", "--root", str(screen.config.ROOT)])

    def test_file_command(self):
        cmd = screen.build_command(screen.BY_KEY["file"], "tests/api/test_x.py")
        self.assertEqual(cmd[-3:], ["run", "pytest", "tests/api/test_x.py"])
        self.assertEqual(cmd[0], "systemd-run")

    def test_cap_never_under_1500(self):
        with mock.patch.object(screen.system, "meminfo", return_value={"MemAvailable": 1 * GIB}):
            self.assertEqual(screen.memory_cap_mb(), 1500)
            self.assertIn("MemoryMax=1500M", screen.build_command(screen.BY_KEY["fast"]))
        with mock.patch.object(screen.system, "meminfo", return_value={"MemAvailable": 2300 * 1024 * 1024}):
            self.assertEqual(screen.memory_cap_mb(), 1600)

    def test_runs_in_session_with_env_and_cwd(self):
        res, _, calls = self.launch("web")
        self.assertTrue(res["ok"])
        self.wait_idle()
        cmd, kw = calls[0]
        self.assertTrue(kw["start_new_session"])
        self.assertEqual(kw["cwd"], str(config.ROOT / "frontend"))
        self.assertEqual(kw["env"]["TRUSTLINK_AUTOSTART"], "0")
        self.assertIsInstance(cmd, list)


class Paths(Base):
    def test_bad_paths_refused(self):
        for p in ["../x.py", "tests/../../etc.py", "/abs.py", "tests/a.txt", "tests/nothing_here.py", None, ""]:
            res, _, calls = self.launch("file", path=p)
            self.assertEqual(res, {"ok": False, "error": "bad_path"}, p)
            self.assertEqual(calls, [])

    def test_good_path_accepted(self):
        with mock.patch.object(screen, "valid_path", wraps=screen.valid_path):
            real = config.ROOT / "backend" / "tests"
            if not real.exists():
                self.skipTest("no backend tests folder")
            f = next(real.rglob("test_*.py"))
            rel = f.relative_to(config.ROOT / "backend").as_posix()
            res, _, calls = self.launch("file", path=rel)
            self.assertTrue(res["ok"])
            self.assertEqual(calls[0][0][-1], rel)
            self.wait_idle()

    def test_bad_target(self):
        res, _, _ = self.launch("nope")
        self.assertEqual(res, {"ok": False, "error": "bad_target"})


class Rules(Base):
    def test_busy_while_running(self):
        res, proc, _ = self.launch("web", hold=True)
        self.assertTrue(res["ok"])
        res2, _, calls = self.launch("web")
        self.assertEqual(res2, {"ok": False, "error": "busy"})
        self.assertEqual(calls, [])
        self.assertEqual(screen.get(None, "/api/tests", {})["running"]["id"], res["id"])
        proc.release = True
        self.wait_idle()
        self.assertIsNone(screen.get(None, "/api/tests", {})["running"])

    def test_services_down_for_backend_lanes(self):
        for target in ("fast", "ml", "browser"):
            res, _, calls = self.launch(target, monitor=FakeMonitor("stopped"))
            self.assertEqual(res, {"ok": False, "error": "services_down"})
            self.assertEqual(calls, [])
        res, _, calls = self.launch("unit", monitor=FakeMonitor("stopped"))
        self.assertTrue(res["ok"])
        self.wait_idle()

    def test_services_down_for_file(self):
        res, _, _ = self.launch("file", monitor=FakeMonitor("stopped"), path="tests/x.py")
        self.assertIn(res["error"], ("bad_path", "services_down"))


class History(Base):
    def test_history_keeps_20(self):
        for i in range(23):
            res, _, _ = self.launch("web", text=f"{i} passed in 1s\n")
            self.assertTrue(res["ok"])
            self.wait_idle()
        rows = screen.get(None, "/api/tests", {})["history"]
        self.assertEqual(len(rows), 20)

    def test_real_exit_code_and_ok(self):
        res, _, _ = self.launch("unit", code=1, text="=== 120 passed in 41.2s ===\n")
        self.wait_idle()
        row = screen.get(None, "/api/tests", {})["history"][0]
        self.assertEqual(row["id"], res["id"])
        self.assertEqual(row["code"], 1)
        self.assertFalse(row["ok"])
        self.assertIn("passed", row["summary"])

    def test_success_is_exit_zero(self):
        self.launch("unit", code=0, text="=== 5 passed in 1.0s ===\n")
        self.wait_idle()
        row = screen.get(None, "/api/tests", {})["history"][0]
        self.assertTrue(row["ok"])
        self.assertEqual(row["code"], 0)

    def test_log_reading(self):
        res, _, _ = self.launch("web", text="\x1b[31mred\x1b[0m line\n")
        self.wait_idle()
        out = screen.get(None, "/api/tests/log", {"id": [res["id"]], "offset": ["0"]})
        self.assertIn("red line", out["text"])
        self.assertNotIn("\x1b", out["text"])
        again = screen.get(None, "/api/tests/log", {"id": [res["id"]], "offset": [str(out["offset"])]})
        self.assertEqual(again["text"], "")
        self.assertEqual(screen.get(None, "/api/tests/log", {"id": ["../../etc"], "offset": ["0"]}), {"error": "not_found"})
        self.assertEqual(screen.get(None, "/api/tests/log", {"id": ["20200101-000000-aaaa"], "offset": ["0"]}), {"error": "not_found"})


class Summary(unittest.TestCase):
    def test_failed_visible(self):
        text = "...\n=== 3 failed, 120 passed in 41.2s ===\n"
        self.assertEqual(screen.summarize(text), "3 failed, 120 passed in 41.2s")

    def test_colored_and_trailing_noise(self):
        text = "\x1b[31m== 1 error in 0.5s ==\x1b[0m\nsome later line\n"
        self.assertIn("1 error", screen.summarize(text))

    def test_non_pytest_uses_last_line(self):
        self.assertEqual(screen.summarize("a\nAll good\n\n"), "All good")

    def test_empty(self):
        self.assertEqual(screen.summarize(""), "")


if __name__ == "__main__":
    unittest.main()
