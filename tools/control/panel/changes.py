import hashlib
import hmac
import json
import secrets
import time
from datetime import datetime

from panel import appapi, journal, system
from panel.config import ROOT, VAR

LOCKS = [
    "backend/uv.lock",
    "frontend/pnpm-lock.yaml",
    "mobile/pnpm-lock.yaml",
    "backend/pyproject.toml",
    "frontend/package.json",
    "mobile/package.json",
]
MIN_GAP = 30 * 60


def _salt() -> bytes:
    p = VAR / "salt"
    if not p.exists():
        VAR.mkdir(parents=True, exist_ok=True)
        p.write_bytes(secrets.token_bytes(32))
        p.chmod(0o600)
    return p.read_bytes()


def _fingerprint(value: str) -> str:
    return hmac.new(_salt(), value.encode(), hashlib.sha256).hexdigest()[:16]


def _file_hash(path: str) -> str | None:
    p = ROOT / path
    if not p.exists():
        return None
    return hashlib.sha256(p.read_bytes()).hexdigest()[:16]


def settings_rows() -> dict | None:
    r = system.psql("SELECT key, value::text FROM settings ORDER BY key")
    if not r.ok:
        return None
    out = {}
    for line in r.out.splitlines():
        if "|" in line:
            k, v = line.split("|", 1)
            out[k] = v
    return out


def current() -> dict:
    head = system.run(["git", "rev-parse", "HEAD"], timeout=10).out.strip()
    dirty = [
        ln[3:] for ln in system.run(["git", "status", "--porcelain", "--untracked-files=all"], timeout=20).out.splitlines() if ln.strip()
    ]
    mig = system.psql("SELECT version_num FROM alembic_version")
    env = system.read_env()
    return {
        "at": time.time(),
        "branch": system.git_branch(),
        "head": head,
        "dirty": sorted(dirty),
        "migration": mig.out.strip() if mig.ok else None,
        "settings": settings_rows(),
        "env": {k: _fingerprint(v) if v else "" for k, v in sorted(env.items())},
        "locks": {p: _file_hash(p) for p in LOCKS},
    }


def path():
    return VAR / "good-states.jsonl"


def states() -> list[dict]:
    if not path().exists():
        return []
    out = []
    for line in path().read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return out


def record(force: bool = False) -> dict | None:
    known = states()
    if known and not force and time.time() - known[-1]["at"] < MIN_GAP:
        return None
    state = current()
    VAR.mkdir(parents=True, exist_ok=True)
    with path().open("a", encoding="utf-8") as f:
        f.write(json.dumps(state) + "\n")
    lines = path().read_text(encoding="utf-8").splitlines()
    if len(lines) > 200:
        path().write_text("\n".join(lines[-200:]) + "\n", encoding="utf-8")
    journal.write("good state recorded", state["head"][:8])
    return state


def reference(mode: str) -> dict | None:
    known = states()
    if not known:
        return None
    if mode == "yesterday":
        today = datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
        before = [s for s in known if s["at"] < today]
        return before[-1] if before else known[0]
    return known[-1]


def compare(ref: dict, now: dict) -> dict:
    items = []
    if ref["head"] != now["head"]:
        log = system.run(["git", "log", "--format=%h %cs %s", f"{ref['head']}..{now['head']}"], timeout=20)
        commits = [ln for ln in log.out.splitlines() if ln.strip()]
        items.append(
            {
                "kind": "commits",
                "title": {"fr": f"{len(commits)} commit(s) depuis", "en": f"{len(commits)} commit(s) since"},
                "detail": commits[:30] or [f"{ref['head'][:8]} → {now['head'][:8]}"],
                "undo": None,
                "manual": {
                    "fr": f"Pour voir le code d'avant sans rien perdre : `git switch --detach {ref['head'][:8]}` (revenir : `git switch -`).",
                    "en": f"To see the code from before without losing anything: `git switch --detach {ref['head'][:8]}` (back: `git switch -`).",
                },
            }
        )
    if ref["branch"] != now["branch"]:
        items.append(
            {
                "kind": "branch",
                "title": {
                    "fr": f"Branche changée : {ref['branch']} → {now['branch']}",
                    "en": f"Branch changed: {ref['branch']} → {now['branch']}",
                },
                "detail": [],
                "undo": None,
                "manual": {"fr": f"`git switch {ref['branch']}`", "en": f"`git switch {ref['branch']}`"},
            }
        )
    new_dirty = sorted(set(now["dirty"]) - set(ref["dirty"]))
    if new_dirty:
        items.append(
            {
                "kind": "files",
                "title": {
                    "fr": f"{len(new_dirty)} fichier(s) modifié(s) non validé(s) en plus",
                    "en": f"{len(new_dirty)} more uncommitted changed file(s)",
                },
                "detail": new_dirty[:40],
                "undo": {"action": "stash", "label": {"fr": "Mettre de côté (git stash)", "en": "Set aside (git stash)"}, "confirm": True},
                "manual": {
                    "fr": "Les fichiers mis de côté reviennent avec `git stash pop`.",
                    "en": "Set-aside files come back with `git stash pop`.",
                },
            }
        )
    if ref.get("migration") != now.get("migration"):
        items.append(
            {
                "kind": "migration",
                "title": {
                    "fr": f"Migration : {ref.get('migration')} → {now.get('migration')}",
                    "en": f"Migration: {ref.get('migration')} → {now.get('migration')}",
                },
                "detail": [],
                "undo": {
                    "action": "restore",
                    "label": {"fr": "Restaurer la sauvegarde de la démo", "en": "Restore the demo snapshot"},
                    "confirm": True,
                },
                "manual": {
                    "fr": "Ou, sur la bonne branche : `uv run alembic upgrade head` (dans backend).",
                    "en": "Or, on the right branch: `uv run alembic upgrade head` (in backend).",
                },
            }
        )
    rs, ns = ref.get("settings") or {}, now.get("settings") or {}
    changed = sorted(k for k in set(rs) | set(ns) if rs.get(k) != ns.get(k))
    for k in changed:
        old = rs.get(k)
        items.append(
            {
                "kind": "setting",
                "key": k,
                "title": {"fr": f"Réglage « {k} » changé", "en": f"Setting '{k}' changed"},
                "detail": [
                    f"{old if old is not None else '(défaut / default)'} → {ns.get(k) if ns.get(k) is not None else '(défaut / default)'}"
                ],
                "undo": {
                    "action": "setting",
                    "arg": k,
                    "label": {"fr": "Remettre l'ancienne valeur", "en": "Put the old value back"},
                    "confirm": False,
                },
                "manual": None,
            }
        )
    env_changed = sorted(k for k in set(ref["env"]) | set(now["env"]) if ref["env"].get(k) != now["env"].get(k))
    if env_changed:
        items.append(
            {
                "kind": "env",
                "title": {"fr": f"{len(env_changed)} clé(s) de .env changée(s)", "en": f"{len(env_changed)} .env key(s) changed"},
                "detail": env_changed,
                "undo": None,
                "manual": {
                    "fr": "Les valeurs ne sont jamais affichées. Corrigez .env à la main, puis redémarrez l'API et le worker.",
                    "en": "Values are never shown. Fix .env by hand, then restart the API and the worker.",
                },
            }
        )
    locks = sorted(k for k in set(ref["locks"]) | set(now["locks"]) if ref["locks"].get(k) != now["locks"].get(k))
    if locks:
        action = (
            "install_backend"
            if any(x.startswith("backend") for x in locks)
            else "install_frontend"
            if any(x.startswith("frontend") for x in locks)
            else "install_mobile"
        )
        items.append(
            {
                "kind": "packages",
                "title": {"fr": "Paquets changés", "en": "Packages changed"},
                "detail": locks,
                "undo": {"action": action, "label": {"fr": "Réinstaller", "en": "Install again"}, "confirm": False},
                "manual": {
                    "fr": "`uv sync` (backend), `pnpm install` (frontend, mobile).",
                    "en": "`uv sync` (backend), `pnpm install` (frontend, mobile).",
                },
            }
        )
    return {"since": ref["at"], "items": items}


PROTECTED = ("tools/control/", "tools/atlas/", "docs/atlas/", "AGENTS.md")


def safe_to_stash(path: str) -> bool:
    if not path or ".." in path or path.startswith(("/", "-")):
        return False
    folder = path.rstrip("/") + "/"
    return not path.startswith(PROTECTED) and not any(p.startswith(folder) or p == path for p in PROTECTED)


def stash(files: list[str]) -> dict:
    keep = [f for f in files if safe_to_stash(f)]
    if not keep:
        return {"ok": False, "error": "no_files"}
    name = f"panel-{datetime.now().astimezone().strftime('%Y%m%d-%H%M%S')}"
    r = system.run(["git", "stash", "push", "-u", "-m", name, "--", *keep], timeout=60)
    journal.write("git stash", "ok" if r.ok else f"exit {r.code}", f"{name}: {len(keep)} file(s) " + (r.out + r.err)[-300:], ok=r.ok)
    return {"ok": r.ok, "name": name, "files": len(keep), "detail": (r.out + r.err)[-400:]}


def undo_setting(key: str, ref: dict) -> dict:
    old = (ref.get("settings") or {}).get(key)
    try:
        if old is None:
            appapi.as_persona("admin", "DELETE", f"/api/v1/admin/settings/{key}")
        else:
            appapi.as_persona("admin", "PUT", f"/api/v1/admin/settings/{key}", {"value": json.loads(old)})
    except appapi.ApiError as e:
        journal.write(f"setting {key} back", f"HTTP {e.status}", e.body, ok=False)
        return {"ok": False, "error": f"HTTP {e.status}"}
    except OSError as e:
        return {"ok": False, "error": repr(e)}
    journal.write(f"setting {key} back", "ok")
    return {"ok": True}
