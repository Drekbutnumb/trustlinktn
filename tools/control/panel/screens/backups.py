import getpass
import hashlib
import json
import os
import re
import shutil
from datetime import datetime
from pathlib import Path

from panel import config, dataops, demo, journal, safety

PREFIX = "backups"
TAB = {"label": {"fr": "Sauvegardes", "en": "Backups"}, "order": 85}
WORD = "RESTAURER"
FOLDER_RE = re.compile(r"^TrustLinkTN-backup-\d{8}-\d{6}$")
DEFAULT_KEEP = 5
STATE = "backups.json"


def load_state() -> dict:
    p = config.VAR / STATE
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    dests = [d for d in data.get("destinations", []) if isinstance(d, str)][:5]
    keep = data.get("keep")
    return {"destinations": dests, "keep": keep if isinstance(keep, int) and 1 <= keep <= 30 else DEFAULT_KEEP}


def save_state(state: dict) -> None:
    config.VAR.mkdir(parents=True, exist_ok=True)
    (config.VAR / STATE).write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")


def file_row(kind: str, path: Path) -> dict:
    st = path.stat()
    return {"kind": kind, "name": path.name, "size": st.st_size, "at": st.st_mtime}


def dumps_in(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    return sorted(p for p in folder.glob("*.dump") if p.is_file())


def local_files() -> list[dict]:
    out = []
    demo_dump = config.ROOT / "data" / "demo-snapshot.dump"
    if demo_dump.is_file():
        out.append(file_row("demo", demo_dump))
    out += [file_row("snapshot", p) for p in dumps_in(dataops.snapshots_dir())]
    out += [file_row("scene", p) for p in dumps_in(demo.scenes_dir())]
    env = config.ROOT / ".env"
    if env.is_file():
        row = file_row("env", env)
        out.append({"kind": "env", "name": row["name"], "size": row["size"], "at": row["at"]})
    return out


def removable() -> list[str]:
    user = getpass.getuser()
    found = []
    for base in (Path("/media") / user, Path("/run/media") / user):
        try:
            kids = sorted(base.iterdir())
        except OSError:
            continue
        found += [str(k) for k in kids if k.is_dir() and os.access(k, os.W_OK)]
    return found


def inside(child: Path, parent: Path) -> bool:
    try:
        child.relative_to(parent)
    except ValueError:
        return False
    return True


def check_dest(raw) -> tuple[Path | None, str | None]:
    if not isinstance(raw, str) or not raw.strip():
        return None, "dest_missing"
    p = Path(raw.strip())
    if not p.is_absolute():
        return None, "dest_not_absolute"
    if not p.exists():
        return None, "dest_not_found"
    if not p.is_dir():
        return None, "dest_not_folder"
    real = p.resolve()
    if not os.access(real, os.W_OK):
        return None, "dest_not_writable"
    if inside(real, config.ROOT.resolve()):
        return None, "dest_inside_project"
    return real, None


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def prune_folders(dest: Path, keep: int) -> list[str]:
    folders = sorted(p for p in dest.iterdir() if FOLDER_RE.match(p.name) and p.is_dir() and not p.is_symlink())
    removed = []
    for old in folders[:-keep] if keep else folders:
        shutil.rmtree(old, ignore_errors=True)
        removed.append(old.name)
    return removed


def copy_out(body: dict) -> dict:
    dest, err = check_dest(body.get("dest"))
    if err:
        return {"ok": False, "error": err}
    with_env = bool(body.get("with_env"))
    fresh = dataops.take_named("for-backup")
    if not fresh.get("ok"):
        return {"ok": False, "error": "fresh_dump_failed"}
    stamp = datetime.now().astimezone().strftime("%Y%m%d-%H%M%S")
    folder = dest / f"TrustLinkTN-backup-{stamp}"
    if folder.exists():
        return {"ok": False, "error": "folder_exists"}
    jobs: list[tuple[Path, str]] = []
    demo_dump = config.ROOT / "data" / "demo-snapshot.dump"
    if demo_dump.is_file():
        jobs.append((demo_dump, "data/demo-snapshot.dump"))
    jobs += [(p, f"snapshots/{p.name}") for p in dumps_in(dataops.snapshots_dir())]
    jobs += [(p, f"scenes/{p.name}") for p in dumps_in(demo.scenes_dir())]
    scenes_meta = config.VAR / "scenes.json"
    if scenes_meta.is_file():
        jobs.append((scenes_meta, "scenes/scenes.json"))
    env = config.ROOT / ".env"
    if with_env and env.is_file():
        jobs.append((env, ".env"))
    lines = [f"TrustLinkTN backup {stamp}", ""]
    total = 0
    try:
        for src, rel in jobs:
            target = folder / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, target)
            if rel == ".env":
                target.chmod(0o600)
            size = target.stat().st_size
            total += size
            lines.append(f"{rel}  {size}  {sha256(target)}")
        (folder / "MANIFEST.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    except OSError as e:
        shutil.rmtree(folder, ignore_errors=True)
        journal.write("backup copy", "failed", str(e)[-300:], ok=False)
        return {"ok": False, "error": "copy_failed", "detail": str(e)[-300:]}
    state = load_state()
    state["destinations"] = [str(dest)] + [d for d in state["destinations"] if d != str(dest)]
    state["destinations"] = state["destinations"][:5]
    save_state(state)
    removed = prune_folders(dest, state["keep"])
    journal.write("backup copy", "ok", f"{len(jobs)} files, {total} bytes, env={with_env}, removed old={len(removed)}")
    return {"ok": True, "folder": str(folder), "files": len(jobs), "bytes": total}


def found(raw) -> dict:
    dest, err = check_dest(raw)
    if err:
        return {"ok": False, "error": err, "folders": []}
    out = []
    for p in sorted((p for p in dest.iterdir() if FOLDER_RE.match(p.name) and p.is_dir() and not p.is_symlink()), reverse=True):
        files = []
        for f in sorted(p.rglob("*.dump")):
            if f.is_file():
                files.append({"name": str(f.relative_to(p)), "size": f.stat().st_size, "at": f.stat().st_mtime})
        out.append({"folder": str(p), "name": p.name, "files": files})
    return {"ok": True, "folders": out}


def restore(body: dict) -> dict:
    res = safety.refuse_if_frozen("restore backup")
    if res is not None:
        return res
    if body.get("confirm") != WORD:
        return {"ok": False, "error": "confirm", "word": WORD}
    raw_folder, name = body.get("folder"), body.get("file")
    if not isinstance(raw_folder, str) or not isinstance(name, str) or not name.endswith(".dump"):
        return {"ok": False, "error": "bad_file"}
    folder = Path(raw_folder)
    if not folder.is_absolute() or not FOLDER_RE.match(folder.name) or not folder.is_dir():
        return {"ok": False, "error": "bad_folder"}
    folder = folder.resolve()
    path = (folder / name).resolve()
    if not inside(path, folder) or path == folder or not path.is_file():
        return {"ok": False, "error": "bad_file"}
    before = dataops.take_named("before-backup-restore")
    if not before.get("ok"):
        return {"ok": False, "error": "safety_snapshot_failed"}
    r = demo.restore_dump(path)
    ok = r.code == 0 or "errors ignored on restore" in r.out
    journal.write(f"backup restore {path.name}", "ok" if ok else f"exit {r.code}", r.out[-400:], ok=ok)
    return {"ok": ok, "detail": r.out[-400:], "saved_before": before.get("path")}


def set_keep(body: dict) -> dict:
    keep = body.get("keep")
    if isinstance(keep, bool) or not isinstance(keep, int) or not 1 <= keep <= 30:
        return {"ok": False, "error": "bad_keep"}
    state = load_state()
    state["keep"] = keep
    save_state(state)
    journal.write("backup keep", "ok", str(keep))
    return {"ok": True, "keep": keep}


def get(monitor, path: str, q: dict):
    if path == "/api/backups":
        state = load_state()
        return {"local": local_files(), "destinations": state["destinations"], "keep": state["keep"], "removable": removable()}
    if path == "/api/backups/found":
        return found((q.get("dest") or [""])[0])
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/backups/copy":
        return copy_out(body)
    if path == "/api/backups/restore":
        return restore(body)
    if path == "/api/backups/keep":
        return set_keep(body)
    return None
