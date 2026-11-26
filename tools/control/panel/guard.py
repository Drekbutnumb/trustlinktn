import json
import subprocess
import time
from datetime import datetime

from panel import appapi, dataops, journal, system
from panel.config import BY_KEY, ROOT, VAR, child_env

SOUND = "/usr/share/sounds/freedesktop/stereo/dialog-warning.oga"
MEM_WARN = 900 * 1024**2
MEM_STOP = 450 * 1024**2


def alert(title: str, body: str, sound: bool = True) -> None:
    try:
        subprocess.Popen(["notify-send", "-u", "critical", "-a", "TrustLinkTN", title, body], env=child_env(), start_new_session=True)
        if sound:
            subprocess.Popen(
                ["canberra-gtk-play", "-i", "dialog-warning"], env=child_env(), start_new_session=True, stderr=subprocess.DEVNULL
            )
    except OSError:
        pass


class Guard:
    def __init__(self, monitor):
        self.monitor = monitor
        self.last_states: dict[str, str] = {}
        self.last_mem_action = 0.0
        self.last_daily_check = ""

    def tick(self) -> None:
        settings = self.monitor.settings.data
        self.crashes(settings.get("alerts", True))
        self.memory()
        self.daily_snapshot()

    def crashes(self, enabled: bool) -> None:
        for key, piece in self.monitor.fast.items():
            st = piece.get("state")
            before = self.last_states.get(key)
            self.last_states[key] = st
            if enabled and before in ("running", "starting", "building") and st == "error":
                name = BY_KEY[key].name["fr"]
                journal.write(f"alert {key}", "stopped by itself", ok=False)
                alert(f"{name} s'est arrêté", "Ouvrez le panneau : « Pourquoi ça ne marche pas ? »")

    def memory(self) -> None:
        avail = system.meminfo().get("MemAvailable", 1 << 40)
        if avail > MEM_WARN or time.time() - self.last_mem_action < 120:
            return
        self.last_mem_action = time.time()
        if avail > MEM_STOP:
            alert("Mémoire presque pleine", f"{avail // 1048576} Mo libres. Fermez ce qui ne sert pas.", sound=False)
            journal.write("memory guard", f"warning {avail // 1048576} MB free", ok=False)
            return
        for key in ("emulator", "expo"):
            if self.monitor.manager.alive(key):
                self.monitor.manager.stop(key)
                journal.write("memory guard", f"stopped {key} ({avail // 1048576} MB free)", ok=False)
                alert("Mémoire pleine", f"Le panneau a arrêté {BY_KEY[key].name['fr']} pour garder la démo en vie.")
                return

    def daily_snapshot(self) -> None:
        today = datetime.now().astimezone().strftime("%Y%m%d")
        if self.last_daily_check == today:
            return
        if self.monitor.fast.get("postgres", {}).get("state") != "running":
            return
        self.last_daily_check = today
        if any(f.name.startswith(today) and "auto-daily" in f.name for f in dataops.snapshots_dir().glob("*.dump")):
            return
        dataops.take_named("auto-daily")


def offline_path():
    return VAR / "offline.json"


def offline_state() -> dict:
    p = offline_path()
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"on": False}


def set_offline(monitor, on: bool) -> dict:
    from panel.screens import settings as settings_screen

    current = offline_state()
    if on == current.get("on"):
        return {"ok": True, "on": on, "unchanged": True}
    env_path = ROOT / ".env"
    if on:
        try:
            rows = appapi.as_persona("admin", "GET", "/api/v1/admin/settings")
            ext = next((r["value"] for r in rows if r["key"] == "ai_external_enabled"), True)
        except (appapi.ApiError, OSError):
            return {"ok": False, "error": "api_down"}
        previous = {
            "ai_external_enabled": ext,
            "SMS_PROVIDER": settings_screen.env_info(env_path)["switches"]["SMS_PROVIDER"],
            "expo_offline": monitor.settings.data.get("expo_offline", False),
        }
        try:
            appapi.as_persona("admin", "PUT", "/api/v1/admin/settings/ai_external_enabled", {"value": False})
        except (appapi.ApiError, OSError) as e:
            return {"ok": False, "error": repr(e)[:200]}
        if previous["SMS_PROVIDER"] != "console":
            settings_screen.set_env(env_path, VAR / "env-backups", {"name": "SMS_PROVIDER", "value": "console", "confirm": True})
        monitor.settings.data["expo_offline"] = True
        monitor.settings.save()
        offline_path().write_text(json.dumps({"on": True, "previous": previous, "since": time.time()}), encoding="utf-8")
        journal.write("room without Wi-Fi", "on")
        return {"ok": True, "on": True, "restart": ["api", "worker", "expo"] if previous["SMS_PROVIDER"] != "console" else ["expo"]}
    previous = current.get("previous", {})
    try:
        appapi.as_persona(
            "admin", "PUT", "/api/v1/admin/settings/ai_external_enabled", {"value": bool(previous.get("ai_external_enabled", True))}
        )
    except (appapi.ApiError, OSError) as e:
        return {"ok": False, "error": repr(e)[:200]}
    sms = previous.get("SMS_PROVIDER")
    restart = ["expo"]
    if sms in ("whatsapp", "android_gateway"):
        settings_screen.set_env(env_path, VAR / "env-backups", {"name": "SMS_PROVIDER", "value": sms, "confirm": True})
        restart = ["api", "worker", "expo"]
    monitor.settings.data["expo_offline"] = bool(previous.get("expo_offline", False))
    monitor.settings.save()
    offline_path().write_text(json.dumps({"on": False}), encoding="utf-8")
    journal.write("room without Wi-Fi", "off")
    return {"ok": True, "on": False, "restart": restart}


def everything_off(monitor) -> dict:
    from panel import stage

    stage.stop_scrcpy()
    stage.close_stage_window()
    return monitor.stop_all()
