import os
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-git-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import system
from panel.screens import git

SEP = git.SEP


class Fake:
    def __init__(self, status="", branches=("main", "dev"), current="main", upstream=True):
        self.calls = []
        self.status = status
        self.branches = list(branches)
        self.current = current
        self.upstream = upstream

    def __call__(self, cmd, *a, **k):
        self.calls.append(cmd)
        ok = lambda out="": system.Result(0, out, "", 0.0)
        sub = cmd[1:]
        if sub[:1] == ["status"]:
            return ok(self.status)
        if sub[:2] == ["rev-parse", "--abbrev-ref"] and "@{u}" in sub:
            return ok("origin/main\n") if self.upstream else system.Result(128, "", "no upstream", 0.0)
        if sub[:2] == ["rev-parse", "--abbrev-ref"]:
            return ok(self.current + "\n")
        if sub[:1] == ["log"]:
            return ok(f"abc123{SEP}2026-01-01{SEP}subject{SEP}me\n")
        if sub[:1] == ["for-each-ref"]:
            if any("committerdate" in x for x in sub):
                return ok("".join(f"{b}{SEP}2026-01-01{SEP}s\n" for b in self.branches))
            return ok("".join(f"{b}\n" for b in self.branches))
        if sub[:1] == ["rev-list"]:
            return ok("2\t3\n")
        return ok()

    def mutating(self):
        return [c for c in self.calls if c[1:2] in (["switch"], ["stash"])]


class GitScreen(unittest.TestCase):
    def setUp(self):
        self._orig = system.run

    def tearDown(self):
        system.run = self._orig

    def use(self, fake):
        system.run = fake
        return fake

    def test_status_shape(self):
        self.use(Fake(status=" M a.py\n?? b.py\n"))
        d = git.get(None, "/api/git", {})
        for k in ("branch", "head", "dirty", "dirty_count", "commits", "branches", "upstream", "ahead", "behind", "commands"):
            self.assertIn(k, d)
        self.assertEqual(d["dirty"], ["a.py", "b.py"])
        self.assertEqual((d["behind"], d["ahead"]), (2, 3))
        self.assertTrue(d["branches"][0]["current"])
        self.assertIn("git push -u origin main", d["commands"])
        self.assertEqual(d["head"]["hash"], "abc123")

    def test_no_upstream(self):
        self.use(Fake(upstream=False))
        d = git.get(None, "/api/git", {})
        self.assertIsNone(d["upstream"])
        self.assertIsNone(d["ahead"])

    def test_switch_refused_when_dirty(self):
        f = self.use(Fake(status=" M a.py\n"))
        r = git.post(None, "/api/git/switch", {"branch": "dev"})
        self.assertEqual((r["ok"], r["error"], r["count"]), (False, "dirty", 1))
        self.assertEqual(f.mutating(), [])

    def test_switch_refused_unknown_branch(self):
        f = self.use(Fake())
        r = git.post(None, "/api/git/switch", {"branch": "nope"})
        self.assertEqual(r, {"ok": False, "error": "no_branch"})
        self.assertEqual(f.mutating(), [])

    def test_switch_ignores_panel_paths(self):
        status = " M tools/control/x.py\n?? docs/atlas/a.md\n M AGENTS.md\n M tools/atlas/b\n"
        f = self.use(Fake(status=status))
        r = git.post(None, "/api/git/switch", {"branch": "dev"})
        self.assertTrue(r["ok"])
        self.assertIn(["git", "switch", "dev"], f.calls)

    def test_create_refuses_bad_names(self):
        f = self.use(Fake())
        for bad in ("-x", "a..b", "", "main", "a b", "x" * 81, "a;ls"):
            r = git.post(None, "/api/git/create", {"name": bad})
            self.assertFalse(r["ok"], bad)
        self.assertEqual(f.mutating(), [])

    def test_create_ok(self):
        f = self.use(Fake())
        r = git.post(None, "/api/git/create", {"name": "feature/x-1"})
        self.assertTrue(r["ok"])
        self.assertIn(["git", "switch", "-c", "feature/x-1"], f.calls)

    def test_commands_are_lists(self):
        f = self.use(Fake(status=" M a.py\n"))
        git.get(None, "/api/git", {})
        git.post(None, "/api/git/create", {"name": "ok-name"})
        for c in f.calls:
            self.assertIsInstance(c, list)
            self.assertEqual(c[0], "git")

    def test_module_has_no_dangerous_commands(self):
        text = Path(git.__file__).read_text(encoding="utf-8")
        code = "\n".join(ln for ln in text.splitlines() if "git push -u origin" not in ln and "git pull" not in ln)
        for bad in ("push", "reset", "rebase", "merge", "--force", "branch -D", '"-D"', "shell=True"):
            self.assertNotIn(bad, code)


if __name__ == "__main__":
    unittest.main()
