import json
import os
import re
import signal
import subprocess
import time
import urllib.request
from pathlib import Path

from panel import journal, relay, system
from panel.config import PORT, VAR, child_env

FIRST_PAGES = {"store": "/dashboard/today", "moderator": "/moderation/claims", "buyer": "/home"}
DEFAULT_CAST = {"buyer": "buyer_amira", "store": "chic_owner", "moderator": "moderator"}
EXPO_GO = "host.exp.exponent"


def path() -> Path:
    return VAR / "stage.json"


def load() -> dict:
    data = {"cast": dict(DEFAULT_CAST), "casts": {}, "auto_follow": False, "phone": "auto", "only_cast": True}
    if path().exists():
        try:
            data.update(json.loads(path().read_text(encoding="utf-8")))
        except (OSError, json.JSONDecodeError):
            pass
    return data


def save(data: dict) -> None:
    VAR.mkdir(parents=True, exist_ok=True)
    path().write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")


_personas: tuple[float, list[dict]] = (0.0, [])


def personas() -> list[dict]:
    global _personas
    if time.time() - _personas[0] < 30 and _personas[1]:
        return _personas[1]
    try:
        with urllib.request.urlopen("http://127.0.0.1:8000/api/v1/dev/personas", timeout=5) as r:
            rows = json.loads(r.read())
    except (OSError, ValueError):
        return _personas[1]
    out = [
        {"key": p["key"], "label": p["label"], "kind": p["kind"], "role": p["role"], "user_id": (p.get("account") or {}).get("user_id")}
        for p in rows
        if p.get("can_sign_in")
    ]
    _personas = (time.time(), out)
    return out


def roles_by_user(cast: dict) -> dict[str, str]:
    ids = {p["key"]: p["user_id"] for p in personas() if p.get("user_id")}
    return {ids[key]: role for role, key in cast.items() if ids.get(key)}


def actor_urls(cast: dict) -> dict:
    out = {}
    for role, info in relay.ACTORS.items():
        base = f"http://127.0.0.1:{info['port']}"
        key = cast.get(role, "")
        nxt = FIRST_PAGES[role]
        out[role] = {
            "base": base,
            "login": f"{base}/__panel/login?key={key}&next={nxt}&t={relay.TOKEN}",
            "logout": f"{base}/__panel/logout?next=/&t={relay.TOKEN}",
            "first": f"{base}{nxt}",
        }
    return out


def phone_serial(prefer: str = "auto") -> str | None:
    devices = system.adb_devices()
    real = [d for d in devices if not d.startswith("emulator-")]
    emu = [d for d in devices if d.startswith("emulator-")]
    if prefer == "real":
        return (real or [None])[0]
    if prefer == "emulator":
        return (emu or [None])[0]
    return (real or emu or [None])[0]


def open_app(serial: str) -> dict:
    installed = EXPO_GO in system.run(["adb", "-s", serial, "shell", "pm", "list", "packages", EXPO_GO], timeout=15).out
    if not installed:
        return {"ok": False, "error": "expo_go_missing"}
    for port in (8000, 3000, 8333, 8081):
        system.run(["adb", "-s", serial, "reverse", f"tcp:{port}", f"tcp:{port}"], timeout=10)
    r = system.run(
        ["adb", "-s", serial, "shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "exp://127.0.0.1:8081"], timeout=20
    )
    journal.write("stage open app", "ok" if r.ok else f"exit {r.code}", r.out + r.err, ok=r.ok)
    return {"ok": r.ok}


def scrcpy_pid_file() -> Path:
    return VAR / "run" / "scrcpy.pid"


def stop_scrcpy() -> None:
    p = scrcpy_pid_file()
    if p.exists():
        try:
            os.killpg(int(p.read_text()), signal.SIGTERM)
        except (ProcessLookupError, ValueError, PermissionError):
            pass
        p.unlink(missing_ok=True)


def show_phone(serial: str, rect: dict | None) -> dict:
    stop_scrcpy()
    cmd = ["scrcpy", "-s", serial, "--no-audio", "--window-title=TrustLinkTN Acheteur", "--stay-awake"]
    env = None
    if rect:
        cmd += [
            f"--window-x={int(rect['x'])}",
            f"--window-y={int(rect['y'])}",
            f"--window-width={int(rect['w'])}",
            f"--window-height={int(rect['h'])}",
            "--window-borderless",
            "--always-on-top",
        ]
        env = child_env({"SDL_VIDEODRIVER": "x11"})
    log = (VAR / "logs" / "scrcpy.log").open("a", encoding="utf-8")
    proc = subprocess.Popen(
        cmd, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, env=env or child_env(), start_new_session=True
    )
    log.close()
    scrcpy_pid_file().parent.mkdir(parents=True, exist_ok=True)
    scrcpy_pid_file().write_text(str(proc.pid))
    journal.write("stage phone window", f"scrcpy {serial}", " ".join(cmd))
    return {"ok": True, "pid": proc.pid}


MONITOR = re.compile(r"^\s*\d+:\s+\+?(\*?)(\S+)\s+(\d+)/\d+x(\d+)/\d+([+-]\d+)([+-]\d+)", re.MULTILINE)


def monitors(text: str | None = None) -> list[dict]:
    text = text if text is not None else system.run(["xrandr", "--listmonitors"], timeout=5).out
    return [
        {"name": name, "w": int(w), "h": int(h), "x": int(x), "y": int(y), "primary": star == "*"}
        for star, name, w, h, x, y in MONITOR.findall(text)
    ]


def chrome_pid_file() -> Path:
    return VAR / "run" / "stage-chrome.pid"


def close_stage_window() -> None:
    p = chrome_pid_file()
    if p.exists():
        try:
            os.killpg(int(p.read_text()), signal.SIGTERM)
        except (ProcessLookupError, ValueError, PermissionError):
            pass
        p.unlink(missing_ok=True)
        time.sleep(1)


def open_stage_window(target: str = "auto") -> dict:
    close_stage_window()
    mons = monitors()
    chosen = None
    if target == "projector" or (target == "auto" and len(mons) > 1):
        chosen = next((m for m in mons if not m["primary"]), None)
    if chosen is None and mons:
        chosen = next((m for m in mons if m["primary"]), mons[0])
    profile = VAR / "chrome-stage"
    profile.mkdir(parents=True, exist_ok=True)
    cmd = [
        "google-chrome",
        f"--user-data-dir={profile}",
        "--ozone-platform=x11",
        "--no-first-run",
        "--no-default-browser-check",
        f"--app=http://127.0.0.1:{PORT}/stage.html?place=1",
        "--class=TrustLinkTNStage",
    ]
    if chosen:
        cmd += [f"--window-position={chosen['x']},{chosen['y']}", f"--window-size={chosen['w']},{chosen['h']}"]
        if not chosen["primary"]:
            cmd.append("--start-fullscreen")
    log = (VAR / "logs" / "stage-chrome.log").open("a", encoding="utf-8")
    proc = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, env=child_env(), start_new_session=True)
    log.close()
    chrome_pid_file().parent.mkdir(parents=True, exist_ok=True)
    chrome_pid_file().write_text(str(proc.pid))
    journal.write("stage window", f"on {chosen['name'] if chosen else 'default screen'}", " ".join(cmd))
    return {"ok": True, "monitor": chosen, "monitors": mons}
