import json
import os
import re
import shutil
import socket
import subprocess
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path

from panel.config import ROOT, child_env


@dataclass
class Result:
    code: int
    out: str
    err: str
    seconds: float

    @property
    def ok(self) -> bool:
        return self.code == 0


def run(cmd: list[str], cwd: Path | None = None, timeout: float = 60, env: dict | None = None, stdin: str | None = None) -> Result:
    start = time.monotonic()
    try:
        p = subprocess.run(
            cmd,
            cwd=str(cwd or ROOT),
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env or child_env(),
            input=stdin,
            check=False,
        )
        return Result(p.returncode, p.stdout, p.stderr, time.monotonic() - start)
    except subprocess.TimeoutExpired as e:
        out = e.stdout.decode(errors="replace") if isinstance(e.stdout, bytes) else (e.stdout or "")
        return Result(124, out, f"timeout after {timeout:.0f}s", time.monotonic() - start)
    except FileNotFoundError as e:
        return Result(127, "", str(e), time.monotonic() - start)


def port_open(port: int, host: str = "127.0.0.1", timeout: float = 0.3) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


SS_PROC = re.compile(r'\("([^"]+)",pid=(\d+)')


def port_owner(port: int) -> dict | None:
    r = run(["ss", "-Htlnp", f"sport = :{port}"], timeout=5)
    if not r.ok or not r.out.strip():
        return None
    m = SS_PROC.search(r.out)
    if not m:
        return {"name": "?", "pid": None, "own": False}
    pid = int(m.group(2))
    return {"name": m.group(1), "pid": pid, "own": owned_by_me(pid)}


def owned_by_me(pid: int) -> bool:
    try:
        return os.stat(f"/proc/{pid}").st_uid == os.getuid()
    except OSError:
        return False


def http_status(url: str, timeout: float = 2.0) -> int | None:
    req = urllib.request.Request(url, headers={"User-Agent": "trustlink-panel"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status
    except urllib.error.HTTPError as e:
        return e.code
    except (urllib.error.URLError, OSError, ValueError):
        return None


def read_env(path: Path | None = None) -> dict[str, str]:
    path = path or ROOT / ".env"
    out = {}
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        out[k.strip()] = v.strip().strip("'\"")
    return out


def pid_alive(pid: int | None) -> bool:
    if not pid:
        return False
    try:
        with open(f"/proc/{pid}/stat") as f:
            state = f.read().rsplit(")", 1)[1].split()[0]
        return state != "Z"
    except OSError:
        return False


def start_ticks(pid: int) -> int | None:
    try:
        with open(f"/proc/{pid}/stat") as f:
            return int(f.read().rsplit(")", 1)[1].split()[19])
    except (OSError, ValueError, IndexError):
        return None


def _children_map() -> dict[int, list[int]]:
    kids: dict[int, list[int]] = {}
    for entry in os.listdir("/proc"):
        if not entry.isdigit():
            continue
        try:
            with open(f"/proc/{entry}/stat") as f:
                ppid = int(f.read().rsplit(")", 1)[1].split()[1])
        except (OSError, ValueError, IndexError):
            continue
        kids.setdefault(ppid, []).append(int(entry))
    return kids


def tree(pid: int, kids: dict[int, list[int]] | None = None) -> list[int]:
    kids = kids if kids is not None else _children_map()
    out, todo = [], [pid]
    while todo:
        p = todo.pop()
        out.append(p)
        todo.extend(kids.get(p, []))
    return out


CLK = os.sysconf("SC_CLK_TCK")
PAGE = os.sysconf("SC_PAGE_SIZE")


def proc_usage(pids: list[int]) -> tuple[float, int]:
    ticks, rss = 0, 0
    for p in pids:
        try:
            with open(f"/proc/{p}/stat") as f:
                fields = f.read().rsplit(")", 1)[1].split()
            ticks += int(fields[11]) + int(fields[12])
            rss += int(fields[21]) * PAGE
        except (OSError, ValueError, IndexError):
            continue
    return ticks / CLK, rss


def meminfo() -> dict[str, int]:
    out = {}
    with open("/proc/meminfo") as f:
        for line in f:
            k, v = line.split(":", 1)
            out[k] = int(v.split()[0]) * 1024
    return out


def disk_free(path: Path = ROOT) -> int:
    return shutil.disk_usage(path).free


def battery() -> int | None:
    for b in Path("/sys/class/power_supply").glob("BAT*"):
        try:
            return int((b / "capacity").read_text().strip())
        except (OSError, ValueError):
            return None
    return None


def docker_awake() -> bool:
    r = run(["systemctl", "is-active", "docker.service"], timeout=5)
    return r.out.strip() == "active"


def compose_ps() -> dict[str, dict]:
    r = run(["docker", "compose", "ps", "--all", "--format", "json"], timeout=20)
    out = {}
    if not r.ok:
        return out
    text = r.out.strip()
    rows = json.loads(text) if text.startswith("[") else [json.loads(ln) for ln in text.splitlines() if ln.strip()]
    for row in rows:
        out[row.get("Service")] = row
    return out


def docker_stats() -> dict[str, dict]:
    r = run(["docker", "stats", "--no-stream", "--format", "{{json .}}"], timeout=30)
    out = {}
    if not r.ok:
        return out
    for ln in r.out.splitlines():
        try:
            row = json.loads(ln)
        except json.JSONDecodeError:
            continue
        out[row.get("Name")] = row
    return out


def db_name() -> str:
    return os.environ.get("TRUSTLINK_PANEL_DB") or read_env().get("POSTGRES_DB", "trustlink")


def psql(sql: str, timeout: float = 15) -> Result:
    env = read_env()
    user = env.get("POSTGRES_USER", "trustlink")
    db = db_name()
    return run(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "-e",
            "PGOPTIONS=-c default_transaction_read_only=on",
            "postgres",
            "psql",
            "-U",
            user,
            "-d",
            db,
            "-v",
            "ON_ERROR_STOP=1",
            "-tAc",
            sql,
        ],
        timeout=timeout,
    )


def migration_heads() -> list[str]:
    revs, downs = set(), set()
    for f in (ROOT / "backend" / "alembic" / "versions").glob("*.py"):
        text = f.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"^revision\s*(?::\s*str)?\s*=\s*['\"]([^'\"]+)", text, re.MULTILINE)
        if m:
            revs.add(m.group(1))
        d = re.search(r"^down_revision[^=]*=\s*(.+)$", text, re.MULTILINE)
        if d:
            downs.update(re.findall(r"['\"]([^'\"]+)['\"]", d.group(1)))
    return sorted(revs - downs)


def migration_count_after(current: str) -> int:
    graph = {}
    for f in (ROOT / "backend" / "alembic" / "versions").glob("*.py"):
        text = f.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"^revision\s*(?::\s*str)?\s*=\s*['\"]([^'\"]+)", text, re.MULTILINE)
        d = re.search(r"^down_revision[^=]*=\s*(.+)$", text, re.MULTILINE)
        if m:
            graph[m.group(1)] = re.findall(r"['\"]([^'\"]+)['\"]", d.group(1)) if d else []
    behind = 0
    for head in migration_heads():
        seen, todo = set(), [head]
        while todo:
            r = todo.pop()
            if r == current or r in seen:
                continue
            seen.add(r)
            todo.extend(graph.get(r, []))
        behind = max(behind, len(seen))
    return behind


def git_branch() -> str:
    return run(["git", "rev-parse", "--abbrev-ref", "HEAD"], timeout=10).out.strip()


def git_dirty() -> int:
    r = run(["git", "status", "--porcelain"], timeout=20)
    return len([ln for ln in r.out.splitlines() if ln.strip()])


def newest_mtime(paths: list[Path], skip: tuple[str, ...] = ("node_modules", ".next", "__tests__")) -> float:
    newest = 0.0
    for base in paths:
        if base.is_file():
            newest = max(newest, base.stat().st_mtime)
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = [d for d in dirnames if d not in skip]
            for f in filenames:
                try:
                    newest = max(newest, os.stat(os.path.join(dirpath, f)).st_mtime)
                except OSError:
                    continue
    return newest


def website_build_state() -> dict:
    fe = ROOT / "frontend"
    build_id = fe / ".next" / "BUILD_ID"
    if not build_id.exists():
        return {"built": False, "stale": True, "e2e": False, "reason": "no_build"}
    built_at = build_id.stat().st_mtime
    sources = [fe / "src", fe / "messages", fe / "public", fe / "next.config.ts", fe / "package.json", fe / "pnpm-lock.yaml"]
    newer = newest_mtime([p for p in sources if p.exists()]) > built_at
    manifest = fe / ".next" / "routes-manifest.json"
    e2e = manifest.exists() and "127.0.0.1:8001" in manifest.read_text(encoding="utf-8", errors="ignore")
    return {
        "built": True,
        "stale": newer or e2e,
        "e2e": e2e,
        "built_at": built_at,
        "reason": "e2e_build" if e2e else "sources_newer" if newer else "",
    }


def lan_ip() -> str | None:
    r = run(["ip", "-4", "route", "get", "1.1.1.1"], timeout=5)
    m = re.search(r" src ([0-9.]+)", r.out)
    return m.group(1) if m else None


def adb_devices() -> list[str]:
    r = run(["adb", "devices"], timeout=10)
    return [ln.split()[0] for ln in r.out.splitlines()[1:] if ln.strip().endswith("device")]
