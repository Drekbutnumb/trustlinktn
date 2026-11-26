import json
import re
from pathlib import Path

from panel import system
from panel.config import BY_KEY, DATA, PANEL, PIECES, ROOT
from panel.procs import Manager
from panel.report import scrub


def _load(name: str) -> list[dict]:
    out = []
    for path in (DATA / f"{name}.json", DATA / f"{name}.local.json"):
        if path.exists():
            try:
                out += json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
    return out


def errors() -> list[dict]:
    out = []
    for e in _load("errors"):
        try:
            e["_re"] = re.compile(e["match"], re.IGNORECASE)
        except (re.error, KeyError):
            continue
        out.append(e)
    return out


def public(e: dict) -> dict:
    return {k: v for k, v in e.items() if not k.startswith("_")}


def recipes() -> list[dict]:
    return _load("recipes")


RECENT_MINUTES = 10


def recent_docker_logs(key: str) -> str:
    r = system.run(["docker", "compose", "logs", "--no-color", "--since", f"{RECENT_MINUTES}m", BY_KEY[key].service], timeout=30)
    return r.out + r.err


def scan_logs(manager: Manager, docker_running: set[str]) -> list[dict]:
    known = errors()
    secrets = None
    hits: dict[tuple[str, str], dict] = {}
    for p in PIECES:
        if p.kind == "proc":
            text = manager.recent_text(p.key, minutes=RECENT_MINUTES)
        elif p.key in docker_running:
            text = recent_docker_logs(p.key)
        else:
            continue
        if not text:
            continue
        lines = text.splitlines()
        for e in known:
            if "any" not in e.get("pieces", []) and p.key not in e.get("pieces", []):
                continue
            for line in reversed(lines):
                if e["_re"].search(line):
                    key = (e["id"], p.key)
                    if key not in hits:
                        if secrets is None:
                            from panel.report import env_secrets

                            secrets = env_secrets()
                        hits[key] = {"id": e["id"], "piece": p.key, "line": scrub(line[-300:], secrets), "entry": public(e)}
                    break
    return list(hits.values())


def solved(entry: dict, facts: dict) -> bool:
    fix = entry.get("fix") or {}
    pieces = facts.get("pieces", {})

    def running(key: str) -> bool:
        return pieces.get(key, {}).get("state") == "running"

    action = fix.get("action")
    if action == "start_services":
        return all(running(k) for k in ("postgres", "redis", "storage")) and facts.get("db_ok", True)
    if action in ("start", "restart") and fix.get("arg"):
        return running(fix["arg"]) and pieces.get(fix["arg"], {}).get("uptime_s", 10**9) < 900
    if action == "migrate":
        mig = facts.get("migrations") or {}
        return bool(mig.get("known")) and not mig.get("behind")
    if action == "free_port":
        owner = next((k for k, p in pieces.items() if str(p.get("port")) == str(fix.get("arg"))), None)
        return bool(owner) and running(owner)
    return False


def doc_files() -> list[Path]:
    files = [ROOT / "README.md", ROOT / "CLAUDE.md", ROOT / "AGENTS.md", PANEL / "README.md"]
    files += sorted((ROOT / "docs").rglob("*.md"))
    atlas = ROOT / "docs" / "atlas"
    if not atlas.exists():
        files += sorted((PANEL.parents[1] / "docs" / "atlas").glob("*.md"))
    files += sorted((ROOT / "mobile").glob("*.md")) + sorted((ROOT / "frontend").glob("*.md"))
    seen, out = set(), []
    for f in files:
        if f.exists() and f not in seen and "node_modules" not in f.parts:
            seen.add(f)
            out.append(f)
    return out


_cache: dict[Path, tuple[float, list[str]]] = {}


def _lines(path: Path) -> list[str]:
    mtime = path.stat().st_mtime
    hit = _cache.get(path)
    if hit and hit[0] == mtime:
        return hit[1]
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    _cache[path] = (mtime, lines)
    return lines


def label(path: Path) -> str:
    for base in (PANEL.parents[1], ROOT):
        try:
            return str(path.relative_to(base))
        except ValueError:
            continue
    return path.name


def search(query: str, limit: int = 60) -> list[dict]:
    terms = [t for t in re.split(r"\s+", query.lower().strip()) if len(t) >= 2]
    if not terms:
        return []
    results = []
    for f in doc_files():
        lines = _lines(f)
        name = label(f).lower()
        for i, line in enumerate(lines):
            low = line.lower()
            found = sum(1 for t in terms if t in low)
            if found == len(terms):
                score = found * 10 + (5 if line.startswith("#") else 0) + (3 if any(t in name for t in terms) else 0)
                results.append({"path": label(f), "line": i + 1, "text": line.strip()[:240], "score": score})
    results.sort(key=lambda r: (-r["score"], r["path"], r["line"]))
    return results[:limit]


def doc_text(rel: str) -> dict | None:
    for f in doc_files():
        if label(f) == rel:
            return {"path": rel, "text": "\n".join(_lines(f))}
    return None


def commands(manager: Manager) -> list[dict]:
    out = []
    for p in PIECES:
        if p.kind == "docker":
            out.append(
                {
                    "group": p.name,
                    "label": "start / stop",
                    "cmd": f"docker compose up -d {p.service}  /  docker compose stop {p.service}",
                    "cwd": ".",
                }
            )
            continue
        try:
            cmd, env = manager.command(p.key)
        except KeyError:
            continue
        prefix = " ".join(f"{k}={v}" for k, v in env.items() if k != "BROWSER")
        shown = " ".join(cmd)
        if cmd[:2] == ["bash", "-c"]:
            shown = cmd[2]
        if cmd[:2] == ["script", "-qefc"]:
            shown = cmd[2]
        out.append({"group": p.name, "label": "start", "cmd": f"{prefix} {shown}".strip(), "cwd": p.cwd or "."})
    fixed = [
        (
            {"fr": "Services", "en": "Services"},
            "all",
            "scripts/services.sh start   |   scripts/services.sh stop   |   scripts/services.sh status",
            ".",
        ),
        (
            {"fr": "Base", "en": "Database"},
            "migrations",
            "uv run alembic current   |   uv run alembic heads   |   uv run alembic upgrade head",
            "backend",
        ),
        ({"fr": "Démo", "en": "Demo"}, "data", "scripts/demo.sh snapshot   |   scripts/demo.sh restore", "."),
        ({"fr": "Démo", "en": "Demo"}, "seed", "uv run python -m app.demo.seed --yes-wipe", "backend"),
        ({"fr": "Installation", "en": "Install"}, "backend", "uv sync", "backend"),
        ({"fr": "Installation", "en": "Install"}, "website", "pnpm install", "frontend"),
        ({"fr": "Installation", "en": "Install"}, "phone app", "pnpm install", "mobile"),
        (
            {"fr": "Téléphone", "en": "Phone"},
            "adb reverse",
            "adb reverse tcp:8000 tcp:8000 && adb reverse tcp:3000 tcp:3000 && adb reverse tcp:8333 tcp:8333 && adb reverse tcp:8081 tcp:8081",
            ".",
        ),
        ({"fr": "Téléphone", "en": "Phone"}, "Expo cache", "pnpm start --clear", "mobile"),
        ({"fr": "Atlas", "en": "Atlas"}, "rebuild", "python3 tools/atlas/build.py   |   python3 tools/atlas/build.py --check", "."),
        ({"fr": "Panneau", "en": "Panel"}, "open / stop", "tools/control/start.sh   |   tools/control/start.sh stop", "."),
        ({"fr": "Tests", "en": "Tests"}, "panel", "python3 -m unittest discover -s tools/control/tests", "."),
    ]
    out += [{"group": g, "label": lab, "cmd": c, "cwd": cwd} for g, lab, c, cwd in fixed]
    return out


def known_ports() -> dict[int, str]:
    return {p.port: p.key for p in PIECES if p.port and p.key in BY_KEY}


def docker_running(compose: dict) -> set[str]:
    return {p.key for p in PIECES if p.kind == "docker" and compose.get(p.service, {}).get("State") == "running"}


def has_tools() -> dict[str, bool]:
    return {
        "backend_venv": (ROOT / "backend" / ".venv" / "bin" / "python").exists(),
        "frontend_modules": (ROOT / "frontend" / "node_modules").exists(),
        "mobile_modules": (ROOT / "mobile" / "node_modules").exists(),
        "uv": bool(system.run(["uv", "--version"], timeout=10).ok),
        "pnpm": bool(system.run(["pnpm", "--version"], timeout=10).ok),
    }
