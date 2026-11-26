import re
import subprocess
import time
from datetime import datetime
from pathlib import Path

from panel import journal, system
from panel.config import ROOT, VAR, child_env

CONFIRM = {"restore": "RESTAURER", "seed": "EFFACER"}
KEEP = 10


def snapshots_dir() -> Path:
    return VAR / "snapshots"


def take_named(label: str) -> dict:
    env = system.read_env()
    user = env.get("POSTGRES_USER", "trustlink")
    db = env.get("POSTGRES_DB", "trustlink")
    safe = re.sub(r"[^a-z0-9-]+", "-", label.lower()).strip("-")[:40] or "snapshot"
    out_dir = snapshots_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{datetime.now().astimezone().strftime('%Y%m%d-%H%M%S')}-{safe}.dump"
    with path.open("wb") as fh:
        p = subprocess.run(
            ["docker", "compose", "exec", "-T", "postgres", "pg_dump", "-U", user, "-Fc", db],
            cwd=str(ROOT),
            stdout=fh,
            stderr=subprocess.PIPE,
            timeout=600,
            env=child_env(),
            check=False,
        )
    ok = p.returncode == 0 and path.stat().st_size > 1024
    if not ok:
        path.unlink(missing_ok=True)
    journal.write(f"snapshot {safe}", "ok" if ok else f"exit {p.returncode}", p.stderr.decode(errors="replace")[-400:], ok=ok)
    prune()
    return {"ok": ok, "path": str(path) if ok else None}


def prune() -> None:
    files = sorted(snapshots_dir().glob("*.dump"))
    for old in files[:-KEEP]:
        old.unlink(missing_ok=True)


def list_named() -> list[dict]:
    if not snapshots_dir().exists():
        return []
    return [
        {"name": f.name, "size": f.stat().st_size, "at": f.stat().st_mtime} for f in sorted(snapshots_dir().glob("*.dump"), reverse=True)
    ]


def demo_snapshot() -> dict:
    r = system.run([str(ROOT / "scripts" / "demo.sh"), "snapshot"], timeout=600)
    journal.write("demo snapshot", "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-600:], ok=r.ok)
    return {"ok": r.ok, "detail": (r.out + r.err)[-600:]}


def restore(confirm: str) -> dict:
    if confirm != CONFIRM["restore"]:
        return {"ok": False, "error": "confirm", "word": CONFIRM["restore"]}
    if not (ROOT / "data" / "demo-snapshot.dump").exists():
        return {"ok": False, "error": "no_snapshot"}
    before = take_named("before-restore")
    if not before["ok"]:
        return {"ok": False, "error": "safety_snapshot_failed"}
    r = system.run([str(ROOT / "scripts" / "demo.sh"), "restore"], timeout=900)
    journal.write("demo restore", "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-800:], ok=r.ok)
    return {"ok": r.ok, "detail": (r.out + r.err)[-800:], "saved_before": before["path"]}


def seed(confirm: str) -> dict:
    if confirm != CONFIRM["seed"]:
        return {"ok": False, "error": "confirm", "word": CONFIRM["seed"]}
    before = take_named("before-seed")
    if not before["ok"]:
        return {"ok": False, "error": "safety_snapshot_failed"}
    start = time.time()
    r = system.run(["uv", "run", "python", "-m", "app.demo.seed", "--yes-wipe"], cwd=ROOT / "backend", timeout=1800)
    journal.write("demo seed", "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-800:], ok=r.ok)
    return {"ok": r.ok, "detail": (r.out + r.err)[-800:], "seconds": int(time.time() - start), "saved_before": before["path"]}


def install(target: str) -> dict:
    cmds = {
        "install_backend": (["uv", "sync"], ROOT / "backend"),
        "install_frontend": (["pnpm", "install"], ROOT / "frontend"),
        "install_mobile": (["pnpm", "install"], ROOT / "mobile"),
    }
    cmd, cwd = cmds[target]
    r = system.run(cmd, cwd=cwd, timeout=900)
    journal.write(target, "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-800:], ok=r.ok)
    return {"ok": r.ok, "detail": (r.out + r.err)[-800:]}
