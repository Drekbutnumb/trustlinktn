import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-backups-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import config, dataops, demo, safety, system
from panel.screens import backups


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="backups-t-"))
        self.root = self.tmp / "root"
        (self.root / "data").mkdir(parents=True)
        (self.root / "data" / "demo-snapshot.dump").write_bytes(b"demo")
        (self.root / ".env").write_text("A=1\n")
        self.var = self.tmp / "var"
        self.snaps = self.var / "snapshots"
        self.scenes = self.var / "scenes"
        self.snaps.mkdir(parents=True)
        self.scenes.mkdir(parents=True)
        (self.scenes / "01-a.dump").write_bytes(b"scene")
        (self.var / "scenes.json").write_text("{}")
        self.dest = self.tmp / "usb"
        self.dest.mkdir()
        self.saved = (config.ROOT, config.VAR, dataops.snapshots_dir, dataops.take_named, demo.scenes_dir, demo.restore_dump, safety.frozen)
        config.ROOT = self.root
        config.VAR = self.var
        dataops.snapshots_dir = lambda: self.snaps
        demo.scenes_dir = lambda: self.scenes
        self.taken = []
        self.restored = []
        self.order = []

        def take(label):
            self.order.append("take")
            self.taken.append(label)
            p = self.snaps / f"20260101-000000-{label}.dump"
            p.write_bytes(b"snap")
            return {"ok": True, "path": str(p)}

        def restore_dump(path):
            self.order.append("restore")
            self.restored.append(path)
            return system.Result(0, "ok", "", 0)

        dataops.take_named = take
        demo.restore_dump = restore_dump
        safety.frozen = lambda: False

    def tearDown(self):
        (config.ROOT, config.VAR, dataops.snapshots_dir, dataops.take_named, demo.scenes_dir, demo.restore_dump, safety.frozen) = self.saved

    def copy(self, **kw):
        return backups.post(None, "/api/backups/copy", {"dest": str(self.dest), **kw})

    def test_dest_validation(self):
        f = self.tmp / "file"
        f.write_text("x")
        cases = {
            "rel/path": "dest_not_absolute",
            str(self.tmp / "nope"): "dest_not_found",
            str(f): "dest_not_folder",
            str(self.root / "data"): "dest_inside_project",
        }
        for dest, err in cases.items():
            self.assertEqual(backups.post(None, "/api/backups/copy", {"dest": dest})["error"], err)
        self.assertEqual(self.taken, [])

    def test_copy_layout_and_manifest(self):
        res = self.copy()
        self.assertTrue(res["ok"])
        folder = Path(res["folder"])
        self.assertTrue(folder.name.startswith("TrustLinkTN-backup-"))
        self.assertTrue((folder / "data" / "demo-snapshot.dump").exists())
        self.assertTrue((folder / "snapshots" / "20260101-000000-for-backup.dump").exists())
        self.assertTrue((folder / "scenes" / "01-a.dump").exists())
        self.assertTrue((folder / "scenes" / "scenes.json").exists())
        manifest = (folder / "MANIFEST.txt").read_text()
        self.assertIn("data/demo-snapshot.dump  4  ", manifest)
        self.assertNotIn("A=1", manifest)
        self.assertEqual(res["files"], 4)
        self.assertEqual(self.dest.as_posix() in backups.load_state()["destinations"][0], True)

    def test_env_only_when_asked(self):
        folder = Path(self.copy()["folder"])
        self.assertFalse((folder / ".env").exists())
        self.assertNotIn(".env", (folder / "MANIFEST.txt").read_text())
        other = self.tmp / "usb2"
        other.mkdir()
        res = backups.post(None, "/api/backups/copy", {"dest": str(other), "with_env": True})
        env = Path(res["folder"]) / ".env"
        self.assertEqual(env.read_text(), "A=1\n")
        self.assertEqual(stat.S_IMODE(env.stat().st_mode), 0o600)

    def test_keep_deletes_only_matching(self):
        for i in range(4):
            (self.dest / f"TrustLinkTN-backup-2025010{i + 1}-000000").mkdir()
        (self.dest / "photos").mkdir()
        (self.dest / "TrustLinkTN-backup-notes").mkdir()
        (self.dest / "TrustLinkTN-backup-20250101-000000.txt").write_text("x")
        self.assertTrue(backups.post(None, "/api/backups/keep", {"keep": 2})["ok"])
        res = self.copy()
        names = sorted(p.name for p in self.dest.iterdir())
        self.assertIn("photos", names)
        self.assertIn("TrustLinkTN-backup-notes", names)
        self.assertIn("TrustLinkTN-backup-20250101-000000.txt", names)
        mine = [n for n in names if backups.FOLDER_RE.match(n)]
        self.assertEqual(len(mine), 2)
        self.assertIn(Path(res["folder"]).name, mine)
        self.assertFalse(backups.post(None, "/api/backups/keep", {"keep": 0})["ok"])
        self.assertFalse(backups.post(None, "/api/backups/keep", {"keep": 31})["ok"])

    def make_backup(self):
        folder = Path(self.copy()["folder"])
        (self.tmp / "x.dump").write_bytes(b"x")
        return folder

    def test_restore_checks(self):
        folder = self.make_backup()
        body = {"folder": str(folder), "file": "scenes/01-a.dump", "confirm": "RESTAURER"}
        self.assertEqual(backups.post(None, "/api/backups/restore", {**body, "confirm": "non"})["error"], "confirm")
        self.assertEqual(backups.post(None, "/api/backups/restore", {**body, "file": "../x.dump"})["error"], "bad_file")
        self.assertEqual(backups.post(None, "/api/backups/restore", {**body, "folder": str(self.dest)})["error"], "bad_folder")
        self.assertEqual(self.restored, [])

    def test_restore_frozen(self):
        folder = self.make_backup()
        safety.frozen = lambda: True
        self.taken.clear()
        res = backups.post(None, "/api/backups/restore", {"folder": str(folder), "file": "scenes/01-a.dump", "confirm": "RESTAURER"})
        self.assertEqual(res["error"], "frozen")
        self.assertEqual(self.taken, [])
        self.assertEqual(self.restored, [])

    def test_restore_takes_safety_copy_first(self):
        folder = self.make_backup()
        self.order.clear()
        res = backups.post(None, "/api/backups/restore", {"folder": str(folder), "file": "scenes/01-a.dump", "confirm": "RESTAURER"})
        self.assertTrue(res["ok"])
        self.assertEqual(self.order, ["take", "restore"])
        self.assertIn("before-backup-restore", self.taken)
        self.assertEqual(self.restored[0], (folder / "scenes" / "01-a.dump").resolve())

    def test_found_lists_dumps(self):
        folder = self.make_backup()
        res = backups.get(None, "/api/backups/found", {"dest": [str(self.dest)]})
        self.assertEqual(res["folders"][0]["name"], folder.name)
        self.assertTrue(any(f["name"] == "data/demo-snapshot.dump" for f in res["folders"][0]["files"]))

    def test_copy_allowed_when_frozen(self):
        safety.frozen = lambda: True
        self.assertTrue(self.copy()["ok"])

    def test_list_hides_env_content(self):
        data = backups.get(None, "/api/backups", {})
        env = next(f for f in data["local"] if f["kind"] == "env")
        self.assertEqual(set(env), {"kind", "name", "size", "at"})
        self.assertNotIn("A=1", str(data))


if __name__ == "__main__":
    unittest.main()
