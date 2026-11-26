import fnmatch
import re
import subprocess
import threading
import time

from panel import changes, journal, safety, system
from panel.config import ROOT, VAR, child_env

PREFIX = "commit"
TAB = {"label": {"fr": "Valider (commit)", "en": "Commit"}, "order": 65}
NEVER = [
    ".env",
    "*/.env",
    ".env.*",
    "*/.env.*",
    "*.pem",
    "*.key",
    "*credentials*.json",
    ".claude/settings.local.json",
    "*/.claude/settings.local.json",
]
ALLOWED_ENV = (".env.example",)
JOB: dict = {"running": False, "steps": [], "ok": None, "message": None, "started": None, "ended": None, "commit": None}
LOCK = threading.Lock()


def blocked(path: str) -> bool:
    name = path.rsplit("/", 1)[-1]
    if name in ALLOWED_ENV:
        return False
    return any(fnmatch.fnmatch(path, pat) or fnmatch.fnmatch(name, pat) for pat in NEVER)


def status() -> list[dict]:
    r = system.run(["git", "status", "--porcelain", "--untracked-files=all"], timeout=30)
    out = []
    for line in r.out.splitlines():
        if len(line) < 4:
            continue
        code, path = line[:2], line[3:]
        if " -> " in path:
            path = path.split(" -> ", 1)[1]
        path = path.strip().strip('"')
        out.append(
            {"path": path, "code": code.strip() or "?", "blocked": blocked(path), "area": path.split("/", 1)[0] if "/" in path else "."}
        )
    return out


def diff(path: str) -> dict:
    files = {f["path"]: f for f in status()}
    if path not in files:
        return {"error": "not_changed"}
    if files[path]["blocked"]:
        return {"path": path, "text": "", "blocked": True}
    if files[path]["code"] == "??":
        p = ROOT / path
        try:
            text = (
                p.read_text(encoding="utf-8", errors="replace")[:100_000]
                if p.is_file() and p.stat().st_size < 2_000_000
                else "(binary or large file)"
            )
        except OSError:
            text = ""
        return {"path": path, "text": "\n".join("+" + ln for ln in text.splitlines()), "new": True}
    r = system.run(["git", "diff", "HEAD", "--", path], timeout=30)
    return {"path": path, "text": r.out[:200_000]}


def checks_for(paths: list[str], level: str) -> list[dict]:
    areas = {p.split("/", 1)[0] for p in paths}
    steps = []
    if "backend" in areas or level == "full":
        steps.append({"name": "ruff check", "cmd": ["uv", "run", "ruff", "check", "."], "cwd": "backend"})
        steps.append({"name": "ruff format --check", "cmd": ["uv", "run", "ruff", "format", "--check", "."], "cwd": "backend"})
        steps.append({"name": "pytest (unit)", "cmd": ["uv", "run", "pytest", "-q"], "cwd": "backend"})
        if level == "full":
            mem = system.meminfo().get("MemAvailable", 0) // 1048576
            cap = max(1500, mem - 700)
            lane = ["systemd-run", "--user", "--scope", "-q", "-p", f"MemoryMax={cap}M", "-p", "MemorySwapMax=4G", "uv", "run", "pytest"]
            steps.append(
                {
                    "name": "pytest fast lane",
                    "cmd": [*lane, "-m", "integration and not ml and not browser and not video and not budget", "-n", "10", "-q"],
                    "cwd": "backend",
                }
            )
    if "frontend" in areas or "docs" in areas or level == "full":
        steps.append({"name": "website pnpm check", "cmd": ["pnpm", "check"], "cwd": "frontend"})
    if "mobile" in areas or level == "full":
        steps.append({"name": "phone app pnpm check", "cmd": ["pnpm", "check"], "cwd": "mobile"})
    if "tools" in areas:
        steps.append({"name": "panel tests", "cmd": ["python3", "-m", "unittest", "discover", "-s", "tools/control/tests"], "cwd": "."})
        steps.append({"name": "atlas check", "cmd": ["python3", "tools/atlas/build.py", "--check"], "cwd": "."})
    return steps


def log_path():
    return VAR / "commit" / "last.log"


def run(body: dict) -> dict:
    res = safety.refuse_if_frozen("commit")
    if res:
        return res
    message = str(body.get("message") or "").strip()
    first = message.splitlines()[0] if message else ""
    if not 3 <= len(first) <= 200:
        return {"ok": False, "error": "message"}
    level = "full" if body.get("level") == "full" else "quick"
    current = {f["path"]: f for f in status()}
    wanted = body.get("files") or list(current)
    files = [f for f in wanted if isinstance(f, str) and f in current and not current[f]["blocked"]]
    refused = [f for f in wanted if isinstance(f, str) and f in current and current[f]["blocked"]]
    if not files:
        return {"ok": False, "error": "no_files", "refused": refused}
    with LOCK:
        if JOB["running"]:
            return {"ok": False, "error": "busy"}
        JOB.update(
            {
                "running": True,
                "steps": [],
                "ok": None,
                "message": first,
                "started": time.time(),
                "ended": None,
                "commit": None,
                "refused": refused,
            }
        )
    threading.Thread(target=_work, args=(files, message, level), daemon=True).start()
    return {"ok": True, "files": len(files), "refused": refused}


def _work(files: list[str], message: str, level: str) -> None:
    log_path().parent.mkdir(parents=True, exist_ok=True)
    ok = True
    with log_path().open("w", encoding="utf-8") as log:
        for step in checks_for(files, level):
            entry = {"name": step["name"], "state": "running", "code": None}
            JOB["steps"].append(entry)
            log.write(f"\n===== {step['name']} : {' '.join(step['cmd'])}\n")
            log.flush()
            p = subprocess.run(
                step["cmd"], cwd=str(ROOT / step["cwd"]), stdout=log, stderr=subprocess.STDOUT, env=child_env(), timeout=3600, check=False
            )
            entry["code"] = p.returncode
            entry["state"] = "done" if p.returncode == 0 else "failed"
            if p.returncode != 0:
                ok = False
                break
        if ok:
            add = system.run(["git", "add", "--", *files], timeout=60)
            staged = system.run(["git", "diff", "--cached", "--name-only"], timeout=30).out.split()
            leaked = [f for f in staged if blocked(f)]
            if not add.ok or leaked:
                ok = False
                if leaked:
                    system.run(["git", "reset", "-q", "--", *leaked], timeout=30)
                JOB["steps"].append(
                    {"name": "git add", "state": "failed", "code": add.code, "detail": "secret file staged" if leaked else add.err[-300:]}
                )
            else:
                commit = system.run(["git", "commit", "-m", message, "--", *files], timeout=120)
                JOB["steps"].append(
                    {
                        "name": "git commit",
                        "state": "done" if commit.ok else "failed",
                        "code": commit.code,
                        "detail": (commit.out + commit.err)[-300:],
                    }
                )
                ok = commit.ok
                if ok:
                    JOB["commit"] = system.run(["git", "log", "-1", "--format=%h %s"], timeout=10).out.strip()
            log.write(f"\n===== git: {'ok' if ok else 'refused'}\n")
    JOB.update({"running": False, "ok": ok, "ended": time.time()})
    journal.write("safe commit", JOB.get("commit") or ("refused: a check failed" if not ok else "ok"), ok=ok)


def log_tail() -> str:
    p = log_path()
    if not p.exists():
        return ""
    text = p.read_text(encoding="utf-8", errors="replace")
    return re.sub(r"\x1b\[[0-9;?]*[ -/]*[@-~]", "", text)[-20_000:]


def get(monitor, path: str, q: dict):
    if path == "/api/commit":
        files = status()
        branch = system.git_branch()
        return {"branch": branch, "files": files, "job": JOB, "frozen": safety.frozen()}
    if path == "/api/commit/diff":
        return diff(q.get("path", [""])[0])
    if path == "/api/commit/log":
        return {"text": log_tail(), "job": JOB}
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/commit/run":
        return run(body)
    if path == "/api/commit/undo":
        res = safety.refuse_if_frozen("undo file")
        if res:
            return res
        f = str(body.get("path", ""))
        if f not in {x["path"] for x in status()}:
            return {"ok": False, "error": "not_changed"}
        return changes.stash([f])
    return None
