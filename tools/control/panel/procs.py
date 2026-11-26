import json
import os
import signal
import subprocess
import threading
import time
from datetime import datetime
from pathlib import Path

from panel import journal, system
from panel.config import AVD, BY_KEY, LOGS, REVERSE_PORTS, ROOT, RUN, SDK, child_env

MAX_LOG = 5 * 1024 * 1024
MARK = "===== panel start "


class PortBusyError(Exception):
    def __init__(self, port: int, owner: dict | None):
        super().__init__(f"port {port} busy")
        self.port = port
        self.owner = owner


def log_path(key: str) -> Path:
    return LOGS / f"{key}.log"


def run_path(key: str) -> Path:
    return RUN / f"{key}.json"


class Manager:
    def __init__(self, settings: dict | None = None):
        LOGS.mkdir(parents=True, exist_ok=True)
        RUN.mkdir(parents=True, exist_ok=True)
        self.settings = settings if settings is not None else {}
        self.lock = threading.RLock()
        self.handles: dict[str, subprocess.Popen] = {}
        self.cpu: dict[str, tuple[float, float]] = {}
        self.reversed_at: float = 0.0
        self.size_marks: dict[str, list[tuple[float, int]]] = {}
        self.seen: dict[str, int] = {}
        self._load_marks()

    def _marks_file(self) -> Path:
        return RUN / "log-marks.json"

    def _load_marks(self) -> None:
        try:
            data = json.loads(self._marks_file().read_text(encoding="utf-8"))
            self.size_marks = {k: [tuple(x) for x in v] for k, v in data.get("marks", {}).items()}
            self.seen = data.get("seen", {})
        except (OSError, json.JSONDecodeError):
            pass

    def _save_marks(self) -> None:
        self._marks_file().write_text(json.dumps({"marks": self.size_marks, "seen": self.seen}), encoding="utf-8")

    def mark_sizes(self) -> None:
        now = time.time()
        for key in BY_KEY:
            p = log_path(key)
            size = p.stat().st_size if p.exists() else 0
            marks = [m for m in self.size_marks.get(key, []) if now - m[0] < 3600 and m[1] <= size]
            marks.append((now, size))
            self.size_marks[key] = marks[-300:]
        self._save_marks()

    def recent_text(self, key: str, minutes: float = 10, max_bytes: int = 300_000) -> str:
        p = log_path(key)
        if not p.exists():
            return ""
        size = p.stat().st_size
        cutoff = time.time() - minutes * 60
        older = [s for t, s in self.size_marks.get(key, []) if t <= cutoff]
        start = max(older[-1] if older else 0, self.seen.get(key, 0), size - max_bytes, 0)
        if start > size:
            start = 0
        with p.open("rb") as f:
            f.seek(start)
            text = f.read().decode("utf-8", errors="replace")
        return text[text.rindex(MARK) :] if MARK in text else text

    def mark_seen(self, key: str) -> None:
        p = log_path(key)
        self.seen[key] = p.stat().st_size if p.exists() else 0
        self._save_marks()

    def record(self, key: str) -> dict:
        p = run_path(key)
        if not p.exists():
            return {}
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}

    def save(self, key: str, data: dict) -> None:
        run_path(key).write_text(json.dumps(data), encoding="utf-8")

    def command(self, key: str) -> tuple[list[str], dict[str, str]]:
        mode = self.settings.get("website_mode", "prod")
        if key == "api":
            cmd = ["uv", "run", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-keep-alive", "75"]
            if self.settings.get("api_reload"):
                cmd.append("--reload")
            return cmd, {}
        if key == "worker":
            return ["uv", "run", "arq", "app.workers.main.WorkerSettings"], {}
        if key == "website":
            if mode == "dev":
                return ["pnpm", "dev", "--port", "3000"], {}
            build = system.website_build_state()
            start = "exec pnpm start --port 3000"
            if build["stale"]:
                script = f"pnpm build || echo 'PANEL: the build failed, starting the last build'; {start}"
            else:
                script = start
            return ["bash", "-c", script], {}
        if key == "expo":
            line = (
                "pnpm start"
                + (" --offline" if self.settings.get("expo_offline") else "")
                + (" --clear" if self.settings.pop("expo_clear_once", False) else "")
            )
            env = {"BROWSER": "none"}
            ip = system.lan_ip()
            if ip:
                env["REACT_NATIVE_PACKAGER_HOSTNAME"] = ip
            return ["script", "-qefc", line, "/dev/null"], env
        if key == "emulator":
            cmd = [str(SDK / "emulator" / "emulator"), "-avd", AVD, "-no-boot-anim"]
            if self.settings.get("emulator_headless", True):
                cmd.append("-no-window")
            return cmd, {}
        raise KeyError(key)

    def alive(self, key: str) -> int | None:
        rec = self.record(key)
        pid = rec.get("pid")
        if pid and system.pid_alive(pid) and self._same(pid, rec):
            return pid
        return None

    def _same(self, pid: int, rec: dict) -> bool:
        ticks = system.start_ticks(pid)
        return ticks is not None and ticks == rec.get("start_ticks", ticks)

    def start(self, key: str, force_port: bool = False) -> dict:
        piece = BY_KEY[key]
        with self.lock:
            if self.alive(key):
                return {"ok": True, "already": True}
            if piece.port and system.port_open(piece.port):
                raise PortBusyError(piece.port, system.port_owner(piece.port))
            cmd, extra = self.command(key)
            log = log_path(key)
            if log.exists() and log.stat().st_size > MAX_LOG:
                log.replace(log.with_suffix(".log.1"))
            fh = log.open("a", encoding="utf-8")
            stamp = datetime.now().astimezone().isoformat(timespec="seconds")
            fh.write(f"\n{MARK}{stamp} : {' '.join(cmd)} =====\n")
            fh.flush()
            cwd = ROOT / piece.cwd if piece.cwd else ROOT
            proc = subprocess.Popen(
                cmd,
                cwd=str(cwd),
                stdout=fh,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
                env=child_env(extra),
                start_new_session=True,
            )
            fh.close()
            self.handles[key] = proc
            ticks = system.start_ticks(proc.pid)
            self.save(
                key,
                {"pid": proc.pid, "pgid": proc.pid, "started": time.time(), "start_ticks": ticks, "cmd": cmd, "exit": None, "wanted": True},
            )
            threading.Thread(target=self._wait, args=(key, proc), daemon=True).start()
            if key == "emulator":
                threading.Thread(target=self._after_emulator, daemon=True).start()
            journal.write(f"start {key}", "started", " ".join(cmd))
            return {"ok": True, "pid": proc.pid}

    def _wait(self, key: str, proc: subprocess.Popen) -> None:
        code = proc.wait()
        with self.lock:
            rec = self.record(key)
            if rec.get("pid") == proc.pid:
                rec["exit"] = code
                rec["ended"] = time.time()
                self.save(key, rec)
                if rec.get("wanted") and code not in (0, -signal.SIGTERM, 143):
                    journal.write(f"{key} stopped by itself", f"exit {code}", ok=False)

    def stop(self, key: str, timeout: float = 15) -> dict:
        with self.lock:
            rec = self.record(key)
            pid = self.alive(key)
            rec["wanted"] = False
            if rec:
                self.save(key, rec)
            if not pid:
                return {"ok": True, "already": True}
            pgid = rec.get("pgid", pid)
        try:
            os.killpg(pgid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline and system.pid_alive(pid):
            time.sleep(0.2)
        if system.pid_alive(pid):
            try:
                os.killpg(pgid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        if key == "emulator":
            system.run(["adb", "-s", "emulator-5554", "emu", "kill"], timeout=10)
        journal.write(f"stop {key}", "stopped")
        return {"ok": True}

    def restart(self, key: str) -> dict:
        self.stop(key)
        return self.start(key)

    def kill_foreign(self, port: int) -> dict:
        owner = system.port_owner(port)
        if not owner or not owner.get("pid") or not owner.get("own"):
            return {"ok": False, "error": "not_own"}
        pid = owner["pid"]
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            return {"ok": True}
        for _ in range(50):
            if not system.pid_alive(pid):
                break
            time.sleep(0.2)
        if system.pid_alive(pid):
            os.kill(pid, signal.SIGKILL)
        journal.write(f"free port {port}", f"stopped {owner['name']} (pid {pid})")
        return {"ok": True, "name": owner["name"]}

    def usage(self, key: str) -> tuple[float | None, int | None]:
        pid = self.alive(key)
        if not pid:
            self.cpu.pop(key, None)
            return None, None
        cpu_s, rss = system.proc_usage(system.tree(pid))
        now = time.monotonic()
        prev = self.cpu.get(key)
        self.cpu[key] = (cpu_s, now)
        if not prev or now - prev[1] <= 0:
            return None, rss
        return max(0.0, (cpu_s - prev[0]) / (now - prev[1]) * 100), rss

    def _after_emulator(self) -> None:
        for _ in range(120):
            time.sleep(3)
            if not self.alive("emulator"):
                return
            r = system.run(["adb", "-s", "emulator-5554", "shell", "getprop", "sys.boot_completed"], timeout=10)
            if r.out.strip() == "1":
                self.reverse()
                return

    def reverse(self) -> dict:
        devices = system.adb_devices()
        done = []
        for d in devices:
            for port in REVERSE_PORTS:
                r = system.run(["adb", "-s", d, "reverse", f"tcp:{port}", f"tcp:{port}"], timeout=10)
                if r.ok:
                    done.append(f"{d}:{port}")
        self.reversed_at = time.time()
        journal.write("adb reverse", ", ".join(done) or "no device", ok=bool(done))
        return {"ok": bool(done), "done": done, "devices": devices}

    def log_text(self, key: str, since_restart: bool = True, max_bytes: int = 400_000) -> str:
        p = log_path(key)
        if not p.exists():
            return ""
        size = p.stat().st_size
        with p.open("rb") as f:
            f.seek(max(0, size - max_bytes))
            text = f.read().decode("utf-8", errors="replace")
        if since_restart and MARK in text:
            text = text[text.rindex(MARK) :]
        return text

    def log_since(self, key: str, offset: int) -> tuple[str, int]:
        p = log_path(key)
        if not p.exists():
            return "", 0
        size = p.stat().st_size
        if offset > size:
            offset = 0
        with p.open("rb") as f:
            f.seek(offset)
            data = f.read(min(size - offset, 400_000))
        return data.decode("utf-8", errors="replace"), offset + len(data)


def docker_action(key: str, action: str) -> system.Result:
    piece = BY_KEY[key]
    if action == "start":
        r = system.run(["docker", "compose", "up", "-d", piece.service], timeout=120)
    elif action == "stop":
        r = system.run(["docker", "compose", "stop", piece.service], timeout=60)
    else:
        r = system.run(["docker", "compose", "restart", piece.service], timeout=90)
    journal.write(f"{action} {key}", "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-1500:], ok=r.ok)
    return r


def docker_logs(key: str, tail: int = 600) -> str:
    piece = BY_KEY[key]
    r = system.run(["docker", "compose", "logs", "--no-color", "--timestamps", "--tail", str(tail), piece.service], timeout=30)
    return r.out + r.err
