import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-tools-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import config
from panel.screens import tools as screen


class FakeRun:
    def __init__(self, out="", code=0):
        self.out, self.code, self.err, self.seconds = out, code, "", 0.0
        self.ok = code == 0


class SearchTests(unittest.TestCase):
    def test_query_length(self):
        self.assertEqual(screen.search("a", "")["error"], "bad_query")
        self.assertEqual(screen.search("a" * 201, "")["error"], "bad_query")

    def test_path_traversal(self):
        for bad in ("../x", "/etc", "backend/../..", "-x", "~"):
            self.assertEqual(screen.search("hello", bad)["error"], "bad_path", bad)

    def test_command_and_env_excluded(self):
        out = "backend/a.py:3:  hello world\n.env:1:SECRET=hello\nsub/.env.local:2:hello\nb.py:9:hello\n"
        with mock.patch.object(screen.system, "run", return_value=FakeRun(out)) as run:
            res = screen.search("hello", "")
        cmd = run.call_args.args[0]
        self.assertEqual(cmd[:6], ["git", "grep", "-n", "-I", "--max-count=5", "-e"])
        self.assertEqual(cmd[6], "hello")
        self.assertEqual([h["file"] for h in res["hits"]], ["backend/a.py", "b.py"])

    def test_limits(self):
        out = "\n".join(f"f{i}.py:1:" + "x" * 500 for i in range(400))
        with mock.patch.object(screen.system, "run", return_value=FakeRun(out)):
            res = screen.search("xx", "")
        self.assertEqual(len(res["hits"]), 300)
        self.assertEqual(len(res["hits"][0]["text"]), 200)

    def test_no_match_is_not_an_error(self):
        with mock.patch.object(screen.system, "run", return_value=FakeRun("", 1)):
            self.assertEqual(screen.search("zzz", "")["hits"], [])
        with mock.patch.object(screen.system, "run", return_value=FakeRun("", 128)):
            self.assertEqual(screen.search("zzz", "")["error"], "search_failed")


class JobTests(unittest.TestCase):
    def test_commands(self):
        jobs = screen._jobs()
        self.assertEqual(jobs["openapi"]["cmd"], ["uv", "run", "python", "scripts/export_openapi.py"])
        self.assertEqual(jobs["openapi"]["env"], {"PYTHONPATH": "."})
        self.assertEqual(jobs["genapi_web"]["dir"], "frontend")
        self.assertEqual(jobs["genapi_mobile"]["dir"], "mobile")
        self.assertEqual(jobs["report_pdf"]["cmd"], ["docs/report/build.sh", "--only-pdf"])
        self.assertEqual(jobs["uml"]["cmd"], ["docs/report/build.sh", "--only-uml"])
        self.assertTrue(all(jobs[k]["freeze"] for k in ("openapi", "genapi_web", "genapi_mobile")))

    def test_freeze_refusal(self):
        with mock.patch.object(screen.safety, "frozen", return_value=True), mock.patch.object(screen, "_start") as start:
            for key in ("openapi", "genapi_web", "genapi_mobile"):
                res = screen.post(None, "/api/tools/run", {"job": key})
                self.assertEqual(res["error"], "frozen")
            start.assert_not_called()

    def test_unknown_job_and_busy(self):
        self.assertEqual(screen.post(None, "/api/tools/run", {"job": "nope"})["error"], "bad_job")
        with mock.patch.object(screen, "_current", {"job": "x"}):
            self.assertEqual(screen.post(None, "/api/tools/run", {"job": "uml"})["error"], "busy")

    def test_real_exit_code(self):
        tmp = Path(tempfile.mkdtemp(prefix="tools-job-"))
        job = {"cmd": ["sh", "-c", "echo hi; exit 3"], "dir": ".", "freeze": False}
        with (
            mock.patch.object(config, "ROOT", tmp),
            mock.patch.object(config, "VAR", tmp / "var"),
            mock.patch.object(screen.safety, "frozen", return_value=False),
        ):
            run = screen._start("uml", job)
            run["proc"].wait()
            for _ in range(100):
                if screen._current is None:
                    break
                import time

                time.sleep(0.05)
            res = screen.get(None, "/api/tools/job", {})
        self.assertEqual(res["run"]["code"], 3)
        self.assertIn("hi", res["log"])


if __name__ == "__main__":
    unittest.main()
