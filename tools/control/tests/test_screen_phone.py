import base64
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-phone-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import system
from panel.screens import phone

SAMPLE = """List of devices attached
R58M12ABCDE            device usb:1-1 product:a52 model:SM_A525F device:a52q transport_id:1
emulator-5554          device product:sdk model:sdk_gphone64 device:emu64 transport_id:2
0123456789             unauthorized usb:1-2 transport_id:3
ZZZ                    offline transport_id:4

"""


class Fake:
    def __init__(self, text=SAMPLE):
        self.calls = []
        self.text = text

    def __call__(self, cmd, **kw):
        self.calls.append(cmd)
        out = self.text if cmd[:3] == ["adb", "devices", "-l"] else ""
        return system.Result(0, out, "", 0.0)


def b64(n):
    return base64.b64encode(b"x" * n).decode()


class Parsing(unittest.TestCase):
    def test_states_and_models(self):
        rows = phone.parse_devices(SAMPLE)
        self.assertEqual([r["state"] for r in rows], ["device", "device", "unauthorized", "offline"])
        self.assertEqual(rows[0]["model"], "SM A525F")
        self.assertFalse(rows[0]["emulator"])
        self.assertTrue(rows[1]["emulator"])
        self.assertEqual(rows[1]["serial"], "emulator-5554")


class Push(unittest.TestCase):
    def post(self, body, fake=None):
        fake = fake or Fake()
        with mock.patch.object(system, "run", fake):
            return phone.post(mock.Mock(), "/api/phone/push", body), fake

    def test_unknown_serial_refused(self):
        r, fake = self.post({"serial": "nope", "name": "a.jpg", "data_b64": b64(5)})
        self.assertEqual(r["error"], "unknown_device")
        self.assertEqual(fake.calls, [["adb", "devices", "-l"]])

    def test_bad_names_refused(self):
        for name in ("a.exe", "a.html", "../a.jpg", "x/../a.png", "a.jpg.exe"):
            r, _ = self.post({"serial": "emulator-5554", "name": name, "data_b64": b64(5)})
            self.assertFalse(r["ok"], name)
            self.assertEqual(r["error"], "bad_name")

    def test_too_big_refused(self):
        r, _ = self.post({"serial": "emulator-5554", "name": "a.jpg", "data_b64": b64(15 * 1024 * 1024 + 1)})
        self.assertEqual(r["error"], "too_big")

    def test_exact_commands(self):
        r, fake = self.post({"serial": "emulator-5554", "name": "my photo.JPG", "data_b64": b64(5)})
        self.assertTrue(r["ok"])
        self.assertEqual(r["name"], "my_photo.JPG")
        local = str(phone.shots_dir() / "upload" / "my_photo.JPG")
        remote = "/sdcard/Pictures/TrustLinkTN/my_photo.JPG"
        self.assertEqual(fake.calls[1], ["adb", "-s", "emulator-5554", "push", local, remote])
        self.assertEqual(
            fake.calls[2],
            [
                "adb",
                "-s",
                "emulator-5554",
                "shell",
                "am",
                "broadcast",
                "-a",
                "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
                "-d",
                f"file://{remote}",
            ],
        )
        self.assertEqual(Path(local).read_bytes(), b"x" * 5)


class Shots(unittest.TestCase):
    def test_keeps_at_most_twenty(self):
        png = b"\x89PNG\r\n" + b"0" * 10
        done = mock.Mock(returncode=0, stdout=png)
        with mock.patch.object(system, "run", Fake()), mock.patch.object(phone.subprocess, "run", return_value=done) as sp:
            for _ in range(25):
                r = phone.post(mock.Mock(), "/api/phone/screenshot", {"serial": "emulator-5554"})
                self.assertTrue(r["ok"])
                self.assertTrue(r["data_url"].startswith("data:image/png;base64,"))
        self.assertEqual(sp.call_args[0][0], ["adb", "-s", "emulator-5554", "exec-out", "screencap", "-p"])
        self.assertLessEqual(len(list(phone.shots_dir().glob("shot-*.png"))), 20)

    def test_unknown_serial_refused(self):
        with mock.patch.object(system, "run", Fake()):
            r = phone.post(mock.Mock(), "/api/phone/screenshot", {"serial": "x"})
        self.assertEqual(r["error"], "unknown_device")


class Situations(unittest.TestCase):
    def run_it(self, serial, what):
        fake = Fake()
        with mock.patch.object(system, "run", fake):
            r = phone.post(mock.Mock(), "/api/phone/situation", {"serial": serial, "what": what})
        return r, fake.calls[2:]

    def test_exact_commands(self):
        e = "emulator-5554"
        locale = ["adb", "-s", e, "shell", "cmd", "locale", "set-app-locales", "host.exp.exponent", "--locales"]
        want = {
            "slow": [["adb", "-s", e, "emu", "network", "speed", "gsm"], ["adb", "-s", e, "emu", "network", "delay", "gprs"]],
            "fast": [["adb", "-s", e, "emu", "network", "speed", "full"], ["adb", "-s", e, "emu", "network", "delay", "none"]],
            "airplane_on": [["adb", "-s", e, "shell", "cmd", "connectivity", "airplane-mode", "enable"]],
            "airplane_off": [["adb", "-s", e, "shell", "cmd", "connectivity", "airplane-mode", "disable"]],
            "dark": [["adb", "-s", e, "shell", "cmd", "uimode", "night", "yes"]],
            "light": [["adb", "-s", e, "shell", "cmd", "uimode", "night", "no"]],
            "arabic": [locale + ["ar-TN"]],
            "french": [locale + ["fr-FR"]],
        }
        for what, cmds in want.items():
            r, calls = self.run_it(e, what)
            self.assertTrue(r["ok"], what)
            self.assertEqual(calls, cmds, what)
        self.assertIn("note", self.run_it(e, "arabic")[0])

    def test_emulator_only_on_real_phone(self):
        for what in ("slow", "fast"):
            r, calls = self.run_it("R58M12ABCDE", what)
            self.assertEqual(r["error"], "emulator_only")
            self.assertEqual(calls, [])
        r, calls = self.run_it("R58M12ABCDE", "dark")
        self.assertTrue(r["ok"])

    def test_unknown_what_and_serial(self):
        r, calls = self.run_it("emulator-5554", "reboot")
        self.assertEqual(r["error"], "bad_situation")
        self.assertEqual(calls, [])
        r, _ = self.run_it("nope", "dark")
        self.assertEqual(r["error"], "unknown_device")


class Apk(unittest.TestCase):
    def setUp(self):
        folder = phone.VAR / "apk"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "jury.apk").write_bytes(b"apk")

    def test_list_and_build_block(self):
        r = phone.get(mock.Mock(), "/api/phone/apk", {})
        self.assertIn("var/apk/jury.apk", [f["file"] for f in r["files"]])
        self.assertTrue(any("eas-cli" in c["cmd"] for c in r["build"]["commands"]))

    def test_install_command(self):
        fake = Fake()
        with mock.patch.object(system, "run", fake):
            r = phone.post(mock.Mock(), "/api/phone/apk/install", {"serial": "emulator-5554", "file": "var/apk/jury.apk"})
        self.assertTrue(r["ok"])
        self.assertEqual(fake.calls[1], ["adb", "-s", "emulator-5554", "install", "-r", str(phone.VAR / "apk" / "jury.apk")])

    def test_install_refuses_other_files(self):
        for name in ("../x.apk", "var/apk/other.apk", "/etc/passwd", None):
            fake = Fake()
            with mock.patch.object(system, "run", fake):
                r = phone.post(mock.Mock(), "/api/phone/apk/install", {"serial": "emulator-5554", "file": name})
            self.assertEqual(r["error"], "unknown_file", name)
            self.assertEqual(len(fake.calls), 1)


if __name__ == "__main__":
    unittest.main()
