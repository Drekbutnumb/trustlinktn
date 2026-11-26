import json
import os
import re
import signal
import subprocess
import threading
import time
from pathlib import Path

from panel import config, journal, safety, system

PREFIX = "tools"
TAB = {"label": {"fr": "Outils", "en": "Tools"}, "order": 97}

MAX_HITS = 300
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def _jobs() -> dict[str, dict]:
    jobs = {
        "openapi": {
            "cmd": ["uv", "run", "python", "scripts/export_openapi.py"],
            "dir": "backend",
            "env": {"PYTHONPATH": "."},
            "freeze": True,
            "label": {"fr": "Exporter OpenAPI", "en": "Export OpenAPI"},
            "about": {
                "fr": "Réécrit docs/design/openapi.json depuis le backend. Lancez ensuite les deux générations du client.",
                "en": "Rewrites docs/design/openapi.json from the backend. Then run both client generations.",
            },
        },
        "genapi_web": {
            "cmd": ["pnpm", "gen:api"],
            "dir": "frontend",
            "freeze": True,
            "label": {"fr": "Client API du site", "en": "Website API client"},
            "about": {
                "fr": "Régénère src/lib/api/schema.d.ts du site depuis openapi.json.",
                "en": "Regenerates the website's src/lib/api/schema.d.ts from openapi.json.",
            },
        },
        "genapi_mobile": {
            "cmd": ["pnpm", "gen:api"],
            "dir": "mobile",
            "freeze": True,
            "label": {"fr": "Client API du téléphone", "en": "Phone API client"},
            "about": {
                "fr": "Régénère src/lib/api/schema.d.ts de l'application depuis openapi.json.",
                "en": "Regenerates the phone app's src/lib/api/schema.d.ts from openapi.json.",
            },
        },
        "report": {
            "cmd": ["docs/report/build.sh"],
            "dir": ".",
            "freeze": False,
            "label": {"fr": "Rapport complet", "en": "Full report"},
            "about": {"fr": "Construit les schémas UML puis le PDF du rapport.", "en": "Builds the UML diagrams, then the report PDF."},
        },
        "report_pdf": {
            "cmd": ["docs/report/build.sh", "--only-pdf"],
            "dir": ".",
            "freeze": False,
            "label": {"fr": "Rapport : PDF seul", "en": "Report: PDF only"},
            "about": {"fr": "Reconstruit seulement le PDF.", "en": "Rebuilds the PDF only."},
        },
        "uml": {
            "cmd": ["docs/report/build.sh", "--only-uml"],
            "dir": ".",
            "freeze": False,
            "label": {"fr": "Rapport : UML seul", "en": "Report: UML only"},
            "about": {"fr": "Reconstruit seulement les schémas UML.", "en": "Rebuilds the UML diagrams only."},
        },
    }
    shot = _screenshot_script()
    if shot:
        jobs["screenshots"] = {
            "cmd": ["pnpm", shot],
            "dir": "frontend",
            "freeze": False,
            "label": {"fr": "Captures du site", "en": "Website screenshots"},
            "about": {"fr": f"Lance « pnpm {shot} » dans le site.", "en": f"Runs “pnpm {shot}” in the website."},
        }
    return jobs


def _screenshot_script() -> str | None:
    try:
        scripts = json.loads((config.ROOT / "frontend" / "package.json").read_text(encoding="utf-8")).get("scripts", {})
    except (OSError, json.JSONDecodeError):
        return None
    for name in scripts:
        if "screenshot" in name.lower():
            return name
    return None


_lock = threading.RLock()
_current: dict | None = None
_last: dict | None = None


def _dir() -> Path:
    d = config.VAR / "tools"
    d.mkdir(parents=True, exist_ok=True)
    return d


def valid_query(q) -> bool:
    return isinstance(q, str) and 2 <= len(q) <= 200 and "\n" not in q and "\x00" not in q


def valid_path(path) -> bool:
    if path in ("", None, "."):
        return True
    if not isinstance(path, str) or ".." in path or path.startswith(("/", "-", "~")) or "\x00" in path:
        return False
    full = (config.ROOT / path).resolve()
    root = config.ROOT.resolve()
    return full.is_dir() and (full == root or root in full.parents)


def is_env_file(file: str) -> bool:
    return any(part.startswith(".env") for part in Path(file).parts)


def parse_hits(out: str) -> list[dict]:
    hits = []
    for ln in out.splitlines():
        parts = ln.split(":", 2)
        if len(parts) < 3 or not parts[1].isdigit() or is_env_file(parts[0]):
            continue
        hits.append({"file": parts[0], "line": int(parts[1]), "text": parts[2].strip()[:200]})
        if len(hits) >= MAX_HITS:
            break
    return hits


def search(q, path) -> dict:
    if not valid_query(q):
        return {"ok": False, "error": "bad_query"}
    if not valid_path(path):
        return {"ok": False, "error": "bad_path"}
    target = path if path not in ("", None) else "."
    r = system.run(["git", "grep", "-n", "-I", "--max-count=5", "-e", q, "--", target, ":(exclude).env*", ":(exclude)**/.env*"], timeout=30)
    if r.code not in (0, 1):
        return {"ok": False, "error": "search_failed"}
    hits = parse_hits(r.out)
    return {"ok": True, "hits": hits, "truncated": len(hits) >= MAX_HITS}


def _tail(path: Path, lines: int = 60) -> str:
    try:
        with path.open("rb") as f:
            f.seek(0, os.SEEK_END)
            end = f.tell()
            f.seek(max(0, end - 60_000))
            text = f.read().decode("utf-8", errors="replace")
    except OSError:
        return ""
    return "\n".join(ANSI.sub("", text).splitlines()[-lines:])


def _watch(run: dict, proc) -> None:
    global _current, _last
    code = proc.wait()
    with _lock:
        run["code"] = code
        run["ended"] = time.time()
        if _current is run:
            _current = None
        _last = run
    journal.write(f"tools {run['job']}", f"exit {code}", _tail(run["log"], 5), ok=code == 0)


def _start(job_key: str, job: dict) -> dict:
    global _current
    cwd = config.ROOT if job["dir"] == "." else config.ROOT / job["dir"]
    log = _dir() / f"{job_key}.log"
    env = config.child_env(job.get("env"))
    with log.open("wb") as fh:
        fh.write(f"$ {' '.join(job['cmd'])}\n".encode())
        fh.flush()
        proc = subprocess.Popen(
            job["cmd"], cwd=str(cwd), stdout=fh, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, env=env, start_new_session=True
        )
    run = {"job": job_key, "started": time.time(), "pid": proc.pid, "log": log, "code": None, "proc": proc}
    _current = run
    threading.Thread(target=_watch, args=(run, proc), daemon=True).start()
    journal.write(f"tools {job_key}", "started", " ".join(job["cmd"]))
    return run


def _public(run: dict | None) -> dict | None:
    if not run:
        return None
    return {"job": run["job"], "started": run["started"], "code": run["code"], "ended": run.get("ended")}


def _kill(run: dict) -> None:
    try:
        os.killpg(run["pid"], signal.SIGTERM)
    except (ProcessLookupError, PermissionError, OSError):
        return
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        if run["proc"].poll() is not None:
            return
        time.sleep(0.2)
    try:
        os.killpg(run["pid"], signal.SIGKILL)
    except (ProcessLookupError, PermissionError, OSError):
        pass


def get(monitor, path: str, q: dict):
    if path == "/api/tools":
        return {
            "jobs": [
                {"key": k, "label": j["label"], "about": j["about"], "command": " ".join(j["cmd"]), "dir": j["dir"]}
                for k, j in _jobs().items()
            ],
            "running": _public(_current),
        }
    if path == "/api/tools/search":
        return search((q.get("q") or [""])[0], (q.get("path") or [""])[0])
    if path == "/api/tools/job":
        with _lock:
            run = _current or _last
            if not run:
                return {"run": None, "log": ""}
            return {"run": _public(run), "running": run is _current, "log": _tail(run["log"])}
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/tools/run":
        key = body.get("job")
        job = _jobs().get(key) if isinstance(key, str) else None
        if not job:
            return {"ok": False, "error": "bad_job"}
        if job["freeze"]:
            res = safety.refuse_if_frozen(f"tools {key}")
            if res is not None:
                return res
        with _lock:
            if _current is not None:
                return {"ok": False, "error": "busy"}
            try:
                _start(key, job)
            except OSError as e:
                journal.write(f"tools {key}", "not started", str(e), ok=False)
                return {"ok": False, "error": "start_failed"}
        return {"ok": True}
    if path == "/api/tools/stop":
        with _lock:
            run = _current
        if run is None:
            return {"ok": True, "already": True}
        journal.write(f"tools stop {run['job']}", "stop asked")
        threading.Thread(target=_kill, args=(run,), daemon=True).start()
        return {"ok": True}
    return None
