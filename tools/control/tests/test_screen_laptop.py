import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-laptop-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import config
from panel.screens import laptop as screen

FAKE_PHONE = "98 765 432"


class CleanTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="laptop-clean-"))
        self.p1 = mock.patch.object(config, "VAR", self.tmp / "var")
        self.p2 = mock.patch.object(config, "ROOT", self.tmp / "root")
        self.p3 = mock.patch.object(screen.safety, "frozen", return_value=False)
        for p in (self.p1, self.p2, self.p3):
            p.start()
            self.addCleanup(p.stop)

    def test_needs_word_and_known_target(self):
        (self.tmp / "var" / "logs").mkdir(parents=True)
        (self.tmp / "var" / "logs" / "a.log").write_text("x")
        self.assertEqual(screen.clean("logs", "nettoyer")["error"], "confirm")
        self.assertEqual(screen.clean("logs", None)["error"], "confirm")
        self.assertEqual(screen.clean("uv_cache", "NETTOYER")["error"], "bad_target")
        self.assertEqual(screen.clean("../x", "NETTOYER")["error"], "bad_target")
        self.assertTrue((self.tmp / "var" / "logs" / "a.log").exists())

    def test_cleans_content_not_folder(self):
        d = self.tmp / "var" / "logs"
        (d / "sub").mkdir(parents=True)
        (d / "sub" / "b").write_text("12345")
        (d / "a.log").write_text("123")
        res = screen.clean("logs", "NETTOYER")
        self.assertTrue(res["ok"])
        self.assertEqual(res["freed"], 8)
        self.assertTrue(d.is_dir())
        self.assertEqual(list(d.iterdir()), [])

    def test_symlink_not_followed(self):
        outside = self.tmp / "outside"
        outside.mkdir()
        (outside / "keep.txt").write_text("precious")
        d = self.tmp / "var" / "logs"
        d.mkdir(parents=True)
        (d / "link").symlink_to(outside)
        screen.clean("logs", "NETTOYER")
        self.assertTrue((outside / "keep.txt").exists())
        self.assertFalse((d / "link").exists() or (d / "link").is_symlink())

    def test_folder_itself_symlink_refused(self):
        outside = self.tmp / "outside"
        outside.mkdir()
        (outside / "keep.txt").write_text("precious")
        (self.tmp / "var").mkdir()
        (self.tmp / "var" / "logs").symlink_to(outside)
        res = screen.clean("logs", "NETTOYER")
        self.assertEqual(res["freed"], 0)
        self.assertTrue((outside / "keep.txt").exists())

    def test_keeps_newest_three(self):
        d = self.tmp / "var" / "snapshots"
        d.mkdir(parents=True)
        now = time.time()
        for i in range(6):
            f = d / f"s{i}.dump"
            f.write_text("x")
            os.utime(f, (now - (10 - i) * 100, now - (10 - i) * 100))
        res = screen.clean("snapshots", "NETTOYER")
        self.assertEqual(res["kept"], 3)
        self.assertEqual(sorted(p.name for p in d.iterdir()), ["s3.dump", "s4.dump", "s5.dump"])

    def test_frozen_refuses_snapshots(self):
        d = self.tmp / "var" / "snapshots"
        d.mkdir(parents=True)
        (d / "a").write_text("x")
        with mock.patch.object(screen.safety, "frozen", return_value=True):
            self.assertEqual(screen.clean("snapshots", "NETTOYER")["error"], "frozen")
        self.assertTrue((d / "a").exists())


HOME_HTML = f"""<html><head><style>.a{{}}</style><script>var n="11 111 111"</script></head>
<body><p>Contact {FAKE_PHONE} now</p><a href="/disputes/abc">d</a><a href="https://other.example/disputes/zzz">x</a></body></html>"""


class LeakTests(unittest.TestCase):
    def test_finds_and_masks(self):
        pages = {"/": HOME_HTML, "/disputes": "<p>rien 12 3</p>", "/stores": "<p>ok</p>", "/disputes/abc": "<p>+216 22 333 444</p>"}
        asked = []

        def fake(url):
            path = url.replace("http://127.0.0.1:3000", "")
            asked.append(path)
            return (200, pages[path]) if path in pages else (404, "")

        with mock.patch.object(screen, "demo_phones", return_value={"22333444"}):
            res = screen.leaks(fetch=fake)
        self.assertTrue(res["ok"])
        self.assertEqual(res["total"], 2)
        blob = str(res)
        for secret in ("98 765 432", "98765432", "22 333 444", "22333444", "11 111 111"):
            self.assertNotIn(secret, blob)
        self.assertIn("98 ••• •••", blob)
        self.assertNotIn("/zzz", " ".join(asked))
        by_page = {p["page"]: p for p in res["pages"]}
        self.assertEqual(by_page["/"]["matches"], 1)
        self.assertTrue(by_page["/disputes/abc"]["findings"][0]["demo_number"])

    def test_site_down(self):
        self.assertEqual(screen.leaks(fetch=lambda url: None)["error"], "site_down")

    def test_demo_phones_parsed_by_ast(self):
        tmp = Path(tempfile.mkdtemp(prefix="laptop-root-"))
        f = tmp / "backend" / "app" / "demo" / "personas.py"
        f.parent.mkdir(parents=True)
        f.write_text('PERSONAS = [Persona("a", "55 630 130", "user", "x", "l")]\n')
        with mock.patch.object(config, "ROOT", tmp):
            self.assertEqual(screen.demo_phones(), {"55630130"})


class OtherTests(unittest.TestCase):
    def test_hotspot_guide(self):
        class R:
            ok = True
            out = "DEVICE TYPE\nwlp2s0 wifi\n"

        with mock.patch.object(screen.system, "run", return_value=R()):
            res = screen.get(None, "/api/laptop/hotspot", {})
        self.assertIn("wlp2s0", res["devices"])
        self.assertEqual(len(res["guide"]["fr"]), len(res["guide"]["en"]))
        self.assertTrue(any("nmcli device wifi hotspot" in s for s in res["guide"]["en"]))

    def test_updates_parse(self):
        class R:
            def __init__(self, out, code=0):
                self.out, self.code, self.ok = out, code, code == 0

        def fake(cmd, cwd=None, timeout=60, **kw):
            if cmd[0] == "uv":
                return R("proj v0.1.0\n├── fastapi v0.100.0 (latest: v0.200.0)\n└── ruff v1.0\n")
            return R('{"next": {"current": "1", "latest": "2"}}', 1)

        with mock.patch.object(screen.system, "run", side_effect=fake):
            res = screen.run_updates()
        self.assertEqual(res["backend"]["items"], [{"name": "fastapi", "current": "0.100.0", "latest": "0.200.0"}])
        self.assertEqual(res["frontend"]["items"][0]["name"], "next")
        self.assertTrue(res["mobile"]["ok"])


if __name__ == "__main__":
    unittest.main()
