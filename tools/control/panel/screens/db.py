import json
import re
from datetime import datetime

from panel import appapi, dataops, journal, safety, system
from panel.config import ROOT, child_env

PREFIX = "db"
TAB = {"label": {"fr": "Base de données", "en": "Database"}, "order": 30}
DOWN_WORD = "DESCENDRE"
SENSITIVE = re.compile(r"(hmac|encrypted|cipher|password|token|secret|_key$|key_id|salt)", re.IGNORECASE)
PAGE = 50


def migrations() -> list[dict]:
    out = []
    for f in sorted((ROOT / "backend" / "alembic" / "versions").glob("*.py")):
        text = f.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"^revision\s*(?::\s*str)?\s*=\s*['\"]([^'\"]+)", text, re.MULTILINE)
        if m:
            out.append({"revision": m.group(1), "title": f.stem.split("_", 1)[1].replace("_", " ") if "_" in f.stem else f.stem})
    return out


def tables() -> list[dict]:
    r = system.psql(
        "SELECT c.relname, greatest(c.reltuples, 0)::bigint, pg_total_relation_size(c.oid) FROM pg_class c "
        "JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 3 DESC"
    )
    out = []
    for line in r.out.splitlines():
        parts = line.split("|")
        if len(parts) == 3:
            out.append({"name": parts[0], "rows": int(parts[1]), "bytes": int(parts[2])})
    return out


def overview(monitor) -> dict:
    size = system.psql(f"SELECT pg_size_pretty(pg_database_size('{system.db_name()}'))")
    cur = system.psql("SELECT version_num FROM alembic_version")
    current = cur.out.strip() or None if cur.ok else None
    heads = system.migration_heads()
    revs = migrations()
    behind = 0 if current in heads else (system.migration_count_after(current or "") if current else len(revs))
    snap = ROOT / "data" / "demo-snapshot.dump"
    titles = {m["revision"]: m["title"] for m in revs}
    return {
        "reachable": cur.ok,
        "name": system.db_name(),
        "size": size.out.strip() if size.ok else None,
        "current": current,
        "current_title": titles.get(current or ""),
        "heads": heads,
        "behind": behind,
        "recent": revs[-8:][::-1],
        "demo_snapshot": {"exists": snap.exists(), "at": snap.stat().st_mtime if snap.exists() else None},
        "snapshots": dataops.list_named(),
        "tables": tables()[:40],
    }


def quote_literal(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def browse(name: str, page: int, q: str) -> dict:
    known = {t["name"] for t in tables()}
    if name not in known:
        return {"error": "no_table"}
    page = max(0, min(page, 100000))
    cols = system.psql(
        "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' "
        f"AND table_name = {quote_literal(name)} ORDER BY ordinal_position"
    )
    columns = [{"name": c.split("|")[0], "type": c.split("|")[1]} for c in cols.out.splitlines() if "|" in c]
    where = f"WHERE t::text ILIKE {quote_literal('%' + q[:100] + '%')}" if q else ""
    count = system.psql(f'SELECT count(*) FROM "{name}" t {where}')
    rows = system.psql(f"SELECT coalesce(json_agg(x), '[]') FROM (SELECT * FROM \"{name}\" t {where} LIMIT {PAGE} OFFSET {page * PAGE}) x")
    data = json.loads(rows.out.strip() or "[]") if rows.ok else []
    hidden = [c["name"] for c in columns if SENSITIVE.search(c["name"]) or c["type"] == "bytea"]
    for row in data:
        for h in hidden:
            if row.get(h) is not None:
                row[h] = "•••"
        for k, v in list(row.items()):
            if isinstance(v, (dict, list)):
                row[k] = json.dumps(v, ensure_ascii=False)[:300]
            elif isinstance(v, str) and len(v) > 300:
                row[k] = v[:300] + "…"
    return {
        "name": name,
        "columns": columns,
        "hidden": hidden,
        "rows": data,
        "page": page,
        "total": int(count.out.strip() or 0) if count.ok else None,
        "per_page": PAGE,
    }


def downgrade(monitor, confirm: str) -> dict:
    if confirm != DOWN_WORD:
        return {"ok": False, "error": "confirm", "word": DOWN_WORD}
    before = dataops.take_named("before-downgrade")
    if not before["ok"]:
        return {"ok": False, "error": "safety_snapshot_failed"}
    r = system.run(
        ["uv", "run", "alembic", "downgrade", "-1"], cwd=ROOT / "backend", timeout=600, env=child_env({"POSTGRES_DB": system.db_name()})
    )
    journal.write("alembic downgrade -1", "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-1500:], ok=r.ok)
    return {"ok": r.ok, "detail": (r.out + r.err)[-800:], "saved_before": before["path"]}


def waiting_claims() -> list[dict]:
    r = system.psql(
        "SELECT id, coalesce(case_number, ''), title, status, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') FROM claims "
        "WHERE status = 'submitted' ORDER BY created_at DESC LIMIT 30"
    )
    out = []
    for line in r.out.splitlines():
        p = line.split("|")
        if len(p) == 5:
            out.append({"id": p[0], "case": p[1], "title": p[2], "status": p[3], "created": p[4]})
    return out


def jobs(state: str) -> dict:
    try:
        rows = appapi.as_persona("admin", "GET", f"/api/v1/admin/jobs?state={state}&limit=100")
    except appapi.ApiError as e:
        return {"error": f"HTTP {e.status}"}
    except OSError:
        return {"error": "api_down"}
    return {"jobs": [{k: (v if k != "payload" else json.dumps(v)[:200]) for k, v in j.items()} for j in rows]}


def staff_call(persona: str, method: str, path: str, body, label: str) -> dict:
    try:
        res = appapi.as_persona(persona, method, path, body)
    except appapi.ApiError as e:
        journal.write(label, f"HTTP {e.status}", e.body, ok=False)
        return {"ok": False, "error": f"HTTP {e.status}", "detail": e.body[:300]}
    except OSError as e:
        return {"ok": False, "error": repr(e)}
    journal.write(label, "ok")
    return {"ok": True, "result": res if isinstance(res, (dict, list)) else None}


UUID = re.compile(r"^[0-9a-f-]{36}$")


def get(monitor, path: str, q: dict):
    if path == "/api/db":
        return overview(monitor)
    if path == "/api/db/tables":
        return tables()
    if path == "/api/db/table":
        try:
            page = int(q.get("page", ["0"])[0])
        except ValueError:
            page = 0
        return browse(q.get("name", [""])[0], page, q.get("q", [""])[0])
    if path == "/api/db/claims":
        return waiting_claims()
    if path == "/api/db/jobs":
        state = q.get("state", ["failing"])[0]
        return jobs(state if state in ("all", "waiting", "parked", "failing") else "failing")
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/db/upgrade":
        return safety.refuse_if_frozen("migrate") or monitor.migrate()
    if path == "/api/db/downgrade":
        return safety.refuse_if_frozen("downgrade") or downgrade(monitor, str(body.get("confirm", "")))
    if path == "/api/db/snapshot":
        label = re.sub(r"[^a-z0-9-]+", "-", str(body.get("label") or "manuel").lower())[:40] or "manuel"
        return dataops.take_named(label)
    if path == "/api/db/approve":
        cid = str(body.get("id", ""))
        if not UUID.match(cid) or body.get("target_confirmed") is not True:
            return {"ok": False, "error": "bad_input"}
        note = f"Approuvé depuis le panneau le {datetime.now().astimezone().strftime('%Y-%m-%d %H:%M')}"
        return staff_call(
            "moderator",
            "POST",
            f"/api/v1/moderation/claims/{cid}/approve",
            {"target_confirmed": True, "note": note},
            f"approve claim {cid[:8]}",
        )
    if path == "/api/db/retry":
        jid = str(body.get("id", ""))
        if not UUID.match(jid):
            return {"ok": False, "error": "bad_input"}
        return staff_call("admin", "POST", f"/api/v1/admin/jobs/{jid}/retry", None, f"retry job {jid[:8]}")
    if path == "/api/db/reprocess":
        eid = str(body.get("id", ""))
        if not UUID.match(eid):
            return {"ok": False, "error": "bad_input"}
        return staff_call("admin", "POST", f"/api/v1/admin/evidence/{eid}/reprocess", None, f"reprocess evidence {eid[:8]}")
    return None
