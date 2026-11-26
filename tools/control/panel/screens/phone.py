import base64
import binascii
import re
import subprocess
import time
from pathlib import Path

from panel import journal, stage, system
from panel.config import ROOT, VAR

PREFIX = "phone"
TAB = {"label": {"fr": "Téléphone", "en": "Phone"}, "order": 50}

MAX_BYTES = 15 * 1024 * 1024
KEEP_SHOTS = 20
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp")
REMOTE_DIR = "/sdcard/Pictures/TrustLinkTN"
APP_LOCALE_PACKAGE = stage.EXPO_GO
SITUATIONS = {
    "slow": [["emu", "network", "speed", "gsm"], ["emu", "network", "delay", "gprs"]],
    "fast": [["emu", "network", "speed", "full"], ["emu", "network", "delay", "none"]],
    "airplane_on": [["shell", "cmd", "connectivity", "airplane-mode", "enable"]],
    "airplane_off": [["shell", "cmd", "connectivity", "airplane-mode", "disable"]],
    "dark": [["shell", "cmd", "uimode", "night", "yes"]],
    "light": [["shell", "cmd", "uimode", "night", "no"]],
    "arabic": [["shell", "cmd", "locale", "set-app-locales", APP_LOCALE_PACKAGE, "--locales", "ar-TN"]],
    "french": [["shell", "cmd", "locale", "set-app-locales", APP_LOCALE_PACKAGE, "--locales", "fr-FR"]],
}
EMULATOR_ONLY = ("slow", "fast")
APK_DIRS = [
    ("mobile", ROOT / "mobile", False),
    ("mobile/android", ROOT / "mobile" / "android" / "app" / "build" / "outputs" / "apk", True),
]
BUILD_COMMANDS = [
    {"label": {"fr": "Une fois sur ce PC", "en": "Once on this PC"}, "cmd": "scripts\\android-setup.cmd"},
    {"label": {"fr": "Sur un téléphone ou un émulateur branché", "en": "On a plugged phone or emulator"}, "cmd": "npx expo run:android"},
    {
        "label": {"fr": "APK du jury, dans le cloud", "en": "Jury APK, in the cloud"},
        "cmd": "npx eas-cli@latest build --profile preview --platform android",
    },
]
BUILD_NOTE = {
    "fr": "Le panneau ne construit pas l'APK : la commande EAS demande votre propre compte Expo gratuit (vous vous connectez vous-même), puis vous téléchargez le fichier .apk dans mobile/ ou dans le dossier var/apk du panneau.",
    "en": "The panel does not build the APK: the EAS command needs your own free Expo account (you sign in yourself), then you download the .apk file into mobile/ or into the panel's var/apk folder.",
}


def parse_devices(text: str) -> list[dict]:
    out = []
    for line in text.splitlines()[1:]:
        parts = line.split()
        if len(parts) < 2 or line.startswith("*"):
            continue
        info = dict(p.split(":", 1) for p in parts[2:] if ":" in p)
        out.append(
            {
                "serial": parts[0],
                "state": parts[1],
                "model": info.get("model", "").replace("_", " "),
                "emulator": parts[0].startswith("emulator-"),
            }
        )
    return out


def devices() -> list[dict]:
    return parse_devices(system.run(["adb", "devices", "-l"], timeout=10).out)


def known(serial) -> bool:
    return isinstance(serial, str) and any(d["serial"] == serial for d in devices())


def expo_go(serial: str) -> bool:
    r = system.run(["adb", "-s", serial, "shell", "pm", "list", "packages", stage.EXPO_GO], timeout=15)
    return stage.EXPO_GO in r.out


def apk_files() -> dict[str, Path]:
    found: dict[str, Path] = {}
    places = [(label, folder, deep) for label, folder, deep in APK_DIRS] + [("var/apk", VAR / "apk", False)]
    for label, folder, deep in places:
        if not folder.is_dir():
            continue
        for f in sorted(folder.rglob("*.apk") if deep else folder.glob("*.apk")):
            if f.is_file():
                found[f"{label}/{f.relative_to(folder).as_posix()}"] = f
    return found


def apk_list() -> list[dict]:
    rows = []
    for key, f in apk_files().items():
        st = f.stat()
        rows.append(
            {
                "file": key,
                "name": f.name,
                "size": st.st_size,
                "time": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime)),
            }
        )
    return rows


def apk_install(serial: str, file) -> dict:
    files = apk_files()
    if not isinstance(file, str) or file not in files:
        return {"ok": False, "error": "unknown_file"}
    r = system.run(["adb", "-s", serial, "install", "-r", str(files[file])], timeout=300)
    journal.write("phone apk install", "ok" if r.ok else f"exit {r.code}", f"{serial} {file}", ok=r.ok)
    return {"ok": r.ok, "error": None if r.ok else "install_failed", "output": (r.out or r.err)[-300:]}


def situation(serial: str, what) -> dict:
    if what not in SITUATIONS:
        return {"ok": False, "error": "bad_situation"}
    row = next(d for d in devices() if d["serial"] == serial)
    if what in EMULATOR_ONLY and not row["emulator"]:
        return {"ok": False, "error": "emulator_only"}
    ok = True
    for args in SITUATIONS[what]:
        r = system.run(["adb", "-s", serial, *args], timeout=20)
        ok = ok and r.ok
    journal.write("phone situation", "ok" if ok else "failed", f"{serial} {what}", ok=ok)
    out = {"ok": ok, "error": None if ok else "command_failed"}
    if what in ("arabic", "french"):
        out["note"] = {
            "fr": "Rouvrez l'application pour voir la langue changer.",
            "en": "Reopen the app to see the language change.",
        }
    return out


def get(monitor, path: str, q: dict):
    if path == "/api/phone/apk":
        return {"files": apk_list(), "build": {"commands": BUILD_COMMANDS, "note": BUILD_NOTE}}
    if path != "/api/phone":
        return None
    rows = devices()
    return {
        "devices": rows,
        "emulator": monitor.fast.get("emulator"),
        "expo": monitor.fast.get("expo"),
        "expo_go": {d["serial"]: expo_go(d["serial"]) for d in rows if d["state"] == "device"},
    }


def shots_dir():
    return VAR / "phone"


def screenshot(serial: str) -> dict:
    try:
        p = subprocess.run(["adb", "-s", serial, "exec-out", "screencap", "-p"], capture_output=True, timeout=20, check=False)
    except (subprocess.TimeoutExpired, FileNotFoundError) as e:
        return {"ok": False, "error": str(e)}
    if p.returncode != 0 or not p.stdout.startswith(b"\x89PNG"):
        return {"ok": False, "error": "screencap_failed"}
    folder = shots_dir()
    folder.mkdir(parents=True, exist_ok=True)
    name = f"shot-{time.strftime('%Y%m%d-%H%M%S')}-{int(time.time() * 1000) % 1000:03d}.png"
    (folder / name).write_bytes(p.stdout)
    old = sorted(folder.glob("shot-*.png"), key=lambda f: (f.stat().st_mtime, f.name))
    for f in old[:-KEEP_SHOTS]:
        f.unlink(missing_ok=True)
    data = base64.b64encode(p.stdout).decode("ascii")
    return {"ok": True, "name": name, "data_url": f"data:image/png;base64,{data}"}


def safe_name(name) -> str | None:
    if not isinstance(name, str) or not name or "/" in name or "\\" in name or ".." in name:
        return None
    clean = re.sub(r"[^A-Za-z0-9._-]", "_", name).lstrip(".")
    if not clean.lower().endswith(IMAGE_EXT):
        return None
    return clean[-120:]


def push(serial: str, name: str, data_b64) -> dict:
    clean = safe_name(name)
    if not clean:
        return {"ok": False, "error": "bad_name"}
    if not isinstance(data_b64, str) or len(data_b64) > MAX_BYTES * 4 // 3 + 8:
        return {"ok": False, "error": "too_big"}
    try:
        data = base64.b64decode(data_b64, validate=True)
    except (binascii.Error, ValueError):
        return {"ok": False, "error": "bad_data"}
    if not data or len(data) > MAX_BYTES:
        return {"ok": False, "error": "too_big" if data else "bad_data"}
    folder = shots_dir() / "upload"
    folder.mkdir(parents=True, exist_ok=True)
    local = folder / clean
    local.write_bytes(data)
    remote = f"{REMOTE_DIR}/{clean}"
    r = system.run(["adb", "-s", serial, "push", str(local), remote], timeout=60)
    if r.ok:
        system.run(
            [
                "adb",
                "-s",
                serial,
                "shell",
                "am",
                "broadcast",
                "-a",
                "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
                "-d",
                f"file://{remote}",
            ],
            timeout=20,
        )
    journal.write("phone push photo", "ok" if r.ok else f"exit {r.code}", f"{serial} {clean} {len(data)} bytes", ok=r.ok)
    return {"ok": r.ok, "name": clean, "error": None if r.ok else "push_failed"}


def post(monitor, path: str, body: dict):
    if not path.startswith("/api/phone/"):
        return None
    action = path[len("/api/phone/") :]
    if action == "emulator":
        if body.get("action") not in ("start", "stop"):
            return {"ok": False, "error": "bad_action"}
        return monitor.action("emulator", body["action"])
    if action == "reverse":
        return monitor.manager.reverse()
    if action not in ("open", "window", "screenshot", "push", "situation", "apk/install"):
        return None
    serial = body.get("serial")
    if action == "window" and body.get("show") is False:
        stage.stop_scrcpy()
        journal.write("phone window", "closed")
        return {"ok": True}
    if not known(serial):
        return {"ok": False, "error": "unknown_device"}
    if action == "open":
        return stage.open_app(serial)
    if action == "window":
        return stage.show_phone(serial, None)
    if action == "screenshot":
        return screenshot(serial)
    if action == "situation":
        return situation(serial, body.get("what"))
    if action == "apk/install":
        return apk_install(serial, body.get("file"))
    return push(serial, body.get("name"), body.get("data_b64"))
