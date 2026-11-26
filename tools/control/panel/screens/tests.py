import json
import os
import re
import signal
import subprocess
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path

from panel import config, journal, system

PREFIX = "tests"
TAB = {"label": {"fr": "Tests", "en": "Tests"}, "order": 70}

PATH_RE = re.compile(r"^tests/[A-Za-z0-9_/.-]+\.py$")
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
PYTEST_SUMMARY = re.compile(r"(\d+ (passed|failed|error|errors|skipped|deselected|xfailed|xpassed)|no tests ran)")
MAX_HISTORY = 20
MAX_READ = 200 * 1024
KILL_AFTER = 10

LANE_FAST = "integration and not ml and not browser and not video and not budget"
LANE_ML = "integration and ml"
LANE_BROWSER = "integration and (browser or video or budget)"

TARGETS = [
    {
        "key": "fast",
        "dir": "backend",
        "capped": True,
        "db": True,
        "args": ["uv", "run", "pytest", "-m", LANE_FAST, "-n", "10"],
        "label": {"fr": "Tests d'intégration rapides", "en": "Fast integration tests"},
    },
    {
        "key": "ml",
        "dir": "backend",
        "capped": True,
        "db": True,
        "args": ["uv", "run", "pytest", "-m", LANE_ML, "-n", "2"],
        "label": {"fr": "Tests avec vrais modèles IA", "en": "Tests with real AI models"},
    },
    {
        "key": "browser",
        "dir": "backend",
        "capped": True,
        "db": True,
        "args": ["uv", "run", "pytest", "-m", LANE_BROWSER, "-n", "2"],
        "label": {"fr": "Navigateur, vidéo, budget de requêtes", "en": "Browser, video, query budget"},
    },
    {
        "key": "unit",
        "dir": "backend",
        "capped": False,
        "db": False,
        "args": ["uv", "run", "pytest"],
        "label": {"fr": "Tests unitaires du backend", "en": "Backend unit tests"},
    },
    {
        "key": "file",
        "dir": "backend",
        "capped": True,
        "db": True,
        "args": ["uv", "run", "pytest", "<path>"],
        "label": {"fr": "Un seul fichier de test", "en": "One test file"},
    },
    {
        "key": "ruff",
        "dir": "backend",
        "capped": False,
        "db": False,
        "args": ["uv", "run", "ruff", "check", "."],
        "label": {"fr": "Ruff (style Python)", "en": "Ruff (Python style)"},
    },
    {
        "key": "web",
        "dir": "frontend",
        "capped": False,
        "db": False,
        "args": ["pnpm", "check"],
        "label": {"fr": "Site web : pnpm check", "en": "Website: pnpm check"},
    },
    {
        "key": "mobile",
        "dir": "mobile",
        "capped": False,
        "db": False,
        "args": ["pnpm", "check"],
        "label": {"fr": "Application mobile : pnpm check", "en": "Mobile app: pnpm check"},
    },
    {
        "key": "panel",
        "dir": str(config.PANEL),
        "capped": False,
        "db": False,
        "args": ["python3", "-m", "unittest", "discover", "-s", "tests"],
        "label": {"fr": "Tests de ce panneau", "en": "This panel's tests"},
    },
    {
        "key": "atlas",
        "dir": ".",
        "capped": False,
        "db": False,
        "args": ["python3", str(config.PANEL.parent / "atlas" / "build.py"), "--check", "--root", str(config.ROOT)],
        "label": {"fr": "Atlas : vérification", "en": "Atlas: check"},
    },
]
BY_KEY = {t["key"]: t for t in TARGETS}

_lock = threading.RLock()
_current: dict | None = None


def _dir() -> Path:
    d = config.VAR / "tests"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _history_file() -> Path:
    return _dir() / "history.json"


def _load_history() -> list[dict]:
    try:
        data = json.loads(_history_file().read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def _save_history(rows: list[dict]) -> None:
    _history_file().write_text(json.dumps(rows[-MAX_HISTORY:], ensure_ascii=False), encoding="utf-8")


def mem_available_mb() -> int:
    return system.meminfo().get("MemAvailable", 0) // (1024 * 1024)


def memory_cap_mb() -> int:
    return max(1500, mem_available_mb() - 700)


def build_command(target: dict, path: str | None = None) -> list[str]:
    args = [path if a == "<path>" else a for a in target["args"]]
    if target["capped"]:
        cap = memory_cap_mb()
        return ["systemd-run", "--user", "--scope", "-q", "-p", f"MemoryMax={cap}M", "-p", "MemorySwapMax=4G", *args]
    return args


def command_text(target: dict) -> str:
    args = list(target["args"])
    if target["capped"]:
        args = ["systemd-run", "--user", "--scope", "-q", "-p", "MemoryMax=<cap>M", "-p", "MemorySwapMax=4G", *args]
    return " ".join(f'"{a}"' if " " in a or "(" in a else a for a in args)


def valid_path(path) -> bool:
    if not isinstance(path, str) or ".." in path or not PATH_RE.match(path):
        return False
    base = (config.ROOT / "backend").resolve()
    full = (base / path).resolve()
    return full.is_file() and base in full.parents


def clean(text: str) -> str:
    return ANSI.sub("", text)


def summarize(text: str) -> str:
    lines = [ln.strip() for ln in clean(text).splitlines() if ln.strip()]
    for ln in reversed(lines):
        if PYTEST_SUMMARY.search(ln) and (" in " in ln or ln.startswith("=") or "no tests ran" in ln):
            return ln.strip("= ").strip()[:300]
    return lines[-1][:300] if lines else ""


def _tail_text(path: Path, size: int = 40_000) -> str:
    try:
        with path.open("rb") as f:
            f.seek(0, os.SEEK_END)
            end = f.tell()
            f.seek(max(0, end - size))
            return f.read().decode("utf-8", errors="replace")
    except OSError:
        return ""


def _public(run: dict) -> dict:
    return {k: v for k, v in run.items() if k not in ("proc", "stopping")}


def _watch(run: dict, proc) -> None:
    global _current
    code = proc.wait()
    ended = time.time()
    summary = summarize(_tail_text(_dir() / f"{run['id']}.log"))
    row = {
        "id": run["id"],
        "target": run["target"],
        "path": run.get("path"),
        "started": run["started"],
        "ended": ended,
        "seconds": round(ended - run["started"], 1),
        "code": code,
        "summary": summary,
        "ok": code == 0,
        "stopped": bool(run.get("stopping")),
    }
    with _lock:
        rows = _load_history()
        rows.append(row)
        _save_history(rows)
        if _current is run:
            _current = None
    what = run["target"] + (f" {run['path']}" if run.get("path") else "")
    journal.write(f"tests {what}", f"exit {code}", summary, ok=code == 0)


def _start(target: dict, path: str | None) -> dict:
    global _current
    run_id = datetime.now().astimezone().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]
    cmd = build_command(target, path)
    log = _dir() / f"{run_id}.log"
    cwd = config.ROOT if target["dir"] == "." else config.ROOT / target["dir"]
    with log.open("wb") as fh:
        fh.write(f"$ {' '.join(cmd)}\n".encode())
        fh.flush()
        proc = subprocess.Popen(
            cmd,
            cwd=str(cwd),
            stdout=fh,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            env=config.child_env(),
            start_new_session=True,
        )
    run = {"id": run_id, "target": target["key"], "path": path, "started": time.time(), "cmd": cmd, "pid": proc.pid, "proc": proc}
    _current = run
    threading.Thread(target=_watch, args=(run, proc), daemon=True).start()
    what = target["key"] + (f" {path}" if path else "")
    journal.write(f"tests {what}", "started", " ".join(cmd))
    return run


def _known_id(run_id: str) -> bool:
    if _current and _current["id"] == run_id:
        return True
    return any(r.get("id") == run_id for r in _load_history())


def _kill(run: dict) -> None:
    proc = run["proc"]
    pid = run["pid"]
    try:
        os.killpg(pid, signal.SIGTERM)
    except (ProcessLookupError, PermissionError, OSError):
        return
    deadline = time.monotonic() + KILL_AFTER
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            return
        time.sleep(0.2)
    try:
        os.killpg(pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError, OSError):
        pass


def get(monitor, path: str, q: dict):
    if path == "/api/tests":
        with _lock:
            running = _public(_current) if _current else None
            history = list(reversed(_load_history()))
        return {
            "running": running,
            "history": history,
            "targets": [{"key": t["key"], "label": t["label"], "command": command_text(t)} for t in TARGETS],
        }
    if path == "/api/tests/log":
        run_id = (q.get("id") or [""])[0]
        try:
            offset = max(0, int((q.get("offset") or ["0"])[0]))
        except ValueError:
            offset = 0
        with _lock:
            known = _known_id(run_id)
        if not known or not re.fullmatch(r"[0-9a-z-]+", run_id):
            return {"error": "not_found"}
        p = _dir() / f"{run_id}.log"
        if not p.exists():
            return {"text": "", "offset": 0}
        size = p.stat().st_size
        if offset > size:
            offset = 0
        with p.open("rb") as f:
            f.seek(offset)
            data = f.read(min(size - offset, MAX_READ))
        return {"text": clean(data.decode("utf-8", errors="replace")), "offset": offset + len(data)}
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/tests/run":
        target = BY_KEY.get(body.get("target"))
        if not target:
            return {"ok": False, "error": "bad_target"}
        run_path = None
        if target["key"] == "file":
            run_path = body.get("path")
            if not valid_path(run_path):
                return {"ok": False, "error": "bad_path"}
        with _lock:
            if _current is not None:
                return {"ok": False, "error": "busy"}
            if target["db"] and monitor.fast.get("postgres", {}).get("state") != "running":
                return {"ok": False, "error": "services_down"}
            try:
                run = _start(target, run_path)
            except OSError as e:
                journal.write(f"tests {target['key']}", "not started", str(e), ok=False)
                return {"ok": False, "error": "start_failed"}
        return {"ok": True, "id": run["id"]}
    if path == "/api/tests/stop":
        with _lock:
            run = _current
            if run is None:
                return {"ok": True, "already": True}
            run["stopping"] = True
        journal.write(f"tests stop {run['target']}", "stop asked")
        threading.Thread(target=_kill, args=(run,), daemon=True).start()
        return {"ok": True}
    return None
