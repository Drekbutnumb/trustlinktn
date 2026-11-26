import json
import re

from panel import appapi, config, stage, system

PREFIX = "facts"
TAB = {"label": {"fr": "Réponses pour le jury", "en": "Answers for the jury"}, "order": 95}

UUID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
SLUG = re.compile(r"^[a-z0-9][a-z0-9_-]{0,79}$")
SEARCH = re.compile(r"^[\w \-.]{0,60}$")
PHONE = re.compile(r"(?<![\w-])\+?\d(?:[ .]?\d){7,}(?![\w-])")
EMAIL = re.compile(r"[\w.+\-]+@[\w\-]+(\.[\w\-]+)+")
PRIVATE_KEY = re.compile(r"(phone|email|e164|msisdn|_url$|^url$|link)", re.IGNORECASE)
LOG_LINES = 500
LOG_TAIL_BYTES = 600_000


def scrub(text):
    if not isinstance(text, str):
        return text
    return EMAIL.sub("[e-mail]", PHONE.sub("[numéro]", text))


def clean(value):
    if isinstance(value, dict):
        return {k: clean(v) for k, v in value.items() if not PRIVATE_KEY.search(str(k))}
    if isinstance(value, list):
        return [clean(v) for v in value]
    return scrub(value)


def valid_uuid(value) -> str | None:
    text = (value or "").strip() if isinstance(value, str) else ""
    return text.lower() if UUID.match(text) else None


def rows(sql: str) -> list:
    r = system.psql(f"SELECT coalesce(json_agg(q_), '[]'::json) FROM ({sql}) q_")
    if not r.ok:
        raise RuntimeError("database_unreachable")
    text = r.out.strip()
    return json.loads(text) if text else []


def one(sql: str) -> dict:
    r = system.psql(f"SELECT row_to_json(q_) FROM ({sql}) q_")
    if not r.ok:
        raise RuntimeError("database_unreachable")
    text = r.out.strip()
    return json.loads(text) if text else {}


def api_error(e) -> dict:
    if isinstance(e, appapi.ApiError):
        code = ""
        try:
            code = json.loads(e.body).get("error", {}).get("code", "")
        except (ValueError, AttributeError):
            code = ""
        return {"error": "api", "status": e.status, "code": scrub(str(code))[:60]}
    return {"error": "app_unreachable"}


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return round(ordered[0], 1)
    pos = (len(ordered) - 1) * p / 100
    low = int(pos)
    high = min(low + 1, len(ordered) - 1)
    return round(ordered[low] + (ordered[high] - ordered[low]) * (pos - low), 1)


def api_speed(path=None) -> dict:
    path = path or config.VAR / "logs" / "api.log"
    try:
        size = path.stat().st_size
        with path.open("rb") as f:
            f.seek(max(0, size - LOG_TAIL_BYTES))
            text = f.read().decode("utf-8", errors="ignore")
    except OSError:
        return {"samples": 0, "p50": None, "p95": None}
    return speed_of_lines(text.splitlines())


def speed_of_lines(lines: list[str]) -> dict:
    ms = []
    for line in lines:
        line = line.strip()
        if not line.startswith("{") or '"request"' not in line:
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("event") == "request" and isinstance(d.get("ms"), (int, float)):
            ms.append(float(d["ms"]))
    ms = ms[-LOG_LINES:]
    return {"samples": len(ms), "p50": percentile(ms, 50), "p95": percentile(ms, 95)}


def last_test_run() -> dict | None:
    path = config.VAR / "tests" / "history.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, list) or not data:
        return None
    last = data[-1]
    return {
        "target": scrub(str(last.get("target", ""))),
        "ok": bool(last.get("ok")),
        "summary": scrub(str(last.get("summary", "")))[:200],
        "seconds": last.get("seconds"),
        "ended": last.get("ended"),
    }


NUMBERS_SQL = """
SELECT json_build_object(
 'claims_by_status', (SELECT coalesce(json_object_agg(status, n), '{}'::json) FROM (SELECT status, count(*) n FROM claims GROUP BY 1) a),
 'public_by_state', (SELECT coalesce(json_object_agg(s, n), '{}'::json) FROM (
    SELECT CASE WHEN reviewed_by IS NULL AND fast_tracked_at IS NOT NULL THEN 'final_review'
                WHEN reviewed_by IS NULL AND unverified_published_at IS NOT NULL THEN 'unverified'
                ELSE 'verified' END s, count(*) n
    FROM claims WHERE visibility = 'public' AND status <> 'removed_by_moderation' GROUP BY 1) a),
 'stores_total', (SELECT count(*) FROM store_details),
 'stores_verified', (SELECT count(DISTINCT profile_id) FROM ownership_periods WHERE ended_at IS NULL AND valid_until > now()),
 'orders_by_status', (SELECT coalesce(json_object_agg(status, n), '{}'::json) FROM (SELECT status, count(*) n FROM orders GROUP BY 1) a),
 'users', (SELECT count(*) FROM users),
 'evidence_total', (SELECT count(*) FROM evidence),
 'evidence_by_processing', (SELECT coalesce(json_object_agg(processing_status, n), '{}'::json)
    FROM (SELECT processing_status, count(*) n FROM evidence GROUP BY 1) a),
 'notifications_today', (SELECT count(*) FROM notifications WHERE created_at >= date_trunc('day', now()))
) AS d
"""


def numbers() -> dict:
    try:
        r = system.psql(f"SELECT d FROM ({NUMBERS_SQL}) x")
        if not r.ok:
            raise RuntimeError("database_unreachable")
        data = json.loads(r.out.strip())
    except (RuntimeError, ValueError):
        return {"error": "database_unreachable", "api": api_speed(), "tests": last_test_run()}
    data["api"] = api_speed()
    data["tests"] = last_test_run()
    return data


def claims_list(q: str) -> dict:
    q = (q or "").strip().replace("'", " ").replace("’", " ")
    if not SEARCH.match(q):
        return {"error": "bad_search"}
    where = ""
    if q:
        where = f"WHERE title ILIKE '%{q}%' OR case_number ILIKE '%{q}%'"
    try:
        found = rows(
            "SELECT id, case_number, title, status, visibility, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') created "
            f"FROM claims {where} ORDER BY created_at DESC LIMIT 30"
        )
    except (RuntimeError, ValueError):
        return {"error": "database_unreachable"}
    return {"claims": [clean(r) for r in found]}


def who_of(user_id, role=None, direction=None) -> str:
    for p in stage.personas():
        if user_id and p.get("user_id") == user_id:
            return str(p["label"])
    if role == "moderator":
        return "Modérateur"
    swapped = direction == "seller_to_buyer"
    if role == "claimant":
        return "Boutique" if swapped else "Acheteur"
    if role == "respondent":
        if direction == "to_delivery":
            return "Transporteur"
        return "Acheteur" if swapped else "Boutique"
    return "autre compte"


def event(at, kind, label, detail="", who=None, source="") -> dict:
    return {"at": float(at) if at is not None else 0.0, "kind": kind, "label": label, "detail": scrub(detail), "who": who, "source": source}


def story_events(cid: str, claim: dict, entries, evidence, predictions, jobs, notes, audits) -> list[dict]:
    direction = claim.get("direction")
    out = [event(claim.get("created_t"), "claim", "created", f"{claim.get('status', '')} / {claim.get('visibility', '')}")]
    for key, label in (
        ("unverified_t", "published_unverified"),
        ("fast_tracked_t", "fast_tracked"),
        ("reviewed_t", "reviewed"),
        ("resolved_t", "resolved"),
    ):
        if claim.get(key) is not None:
            out.append(event(claim[key], "claim", label))
    checks = claim.get("ai_checks")
    if checks:
        names = sorted(checks.keys())[:8] if isinstance(checks, dict) else [str(len(checks))]
        out.append(event(claim.get("created_t"), "ai", "ai_checks_stored", ", ".join(names)))
    for e in entries:
        who = who_of(e.get("author_user_id"), e.get("role"), direction)
        out.append(event(e["t"], "entry", e.get("entry_type", ""), f"round {e.get('round')} · {e.get('status')}", who))
    for e in evidence:
        out.append(
            event(
                e["t"],
                "evidence",
                e.get("kind_code", ""),
                f"{e.get('status')} · {e.get('processing_status')}",
                who_of(e.get("uploader_user_id"), None, direction),
            )
        )
    for p in predictions:
        out.append(event(p["t"], "ai", p.get("task", ""), f"{p.get('source')} · {p.get('model')} · {p.get('latency_ms')} ms"))
    for j in jobs:
        sent = "envoyé" if j.get("dispatched_t") else "en attente"
        out.append(event(j["t"], "job", j.get("job_type", ""), f"{sent} · {j.get('attempts')} essai(s)", None, "outbox"))
        if j.get("dispatched_t"):
            out.append(event(j["dispatched_t"], "job", j.get("job_type", ""), "dispatched", None, "outbox"))
    for n in notes:
        out.append(event(n["t"], "notification", n.get("kind", ""), "", who_of(n.get("user_id"))))
    for a in audits:
        out.append(event(a["t"], "audit", a.get("action", ""), a.get("target_type", ""), who_of(a.get("actor_id"))))
    out.sort(key=lambda x: x["at"])
    return out


def story(cid_raw) -> dict:
    cid = valid_uuid(cid_raw)
    if not cid:
        return {"error": "bad_id"}
    ev_ids = f"SELECT e.id::text FROM evidence e JOIN claim_entries ce ON ce.id = e.entry_id WHERE ce.claim_id = '{cid}'"
    try:
        claim = one(
            "SELECT case_number, direction, status, visibility, ai_checks, "
            "extract(epoch FROM created_at) created_t, extract(epoch FROM unverified_published_at) unverified_t, "
            "extract(epoch FROM fast_tracked_at) fast_tracked_t, extract(epoch FROM reviewed_at) reviewed_t, "
            f"extract(epoch FROM resolved_at) resolved_t FROM claims WHERE id = '{cid}'"
        )
        if not claim:
            return {"error": "not_found"}
        entries = rows(
            "SELECT author_user_id, role, entry_type, round, status, extract(epoch FROM created_at) t "
            f"FROM claim_entries WHERE claim_id = '{cid}' ORDER BY created_at LIMIT 200"
        )
        evidence = rows(
            "SELECT e.uploader_user_id, e.kind_code, e.status, e.processing_status, extract(epoch FROM e.created_at) t "
            f"FROM evidence e JOIN claim_entries ce ON ce.id = e.entry_id WHERE ce.claim_id = '{cid}' ORDER BY e.created_at LIMIT 200"
        )
        predictions = rows(
            "SELECT task, source, model, latency_ms, extract(epoch FROM created_at) t FROM ai_predictions "
            f"WHERE target_id = '{cid}' ORDER BY created_at LIMIT 100"
        )
        jobs = rows(
            "SELECT job_type, attempts, extract(epoch FROM created_at) t, extract(epoch FROM dispatched_at) dispatched_t FROM outbox "
            f"WHERE payload->>'claim_id' = '{cid}' OR payload->>'evidence_id' IN ({ev_ids}) ORDER BY created_at LIMIT 100"
        )
        notes = rows(
            "SELECT user_id, kind, extract(epoch FROM created_at) t FROM notifications "
            f"WHERE payload->>'claim_id' = '{cid}' ORDER BY created_at LIMIT 100"
        )
        audits = rows(
            "SELECT actor_id, action, target_type, extract(epoch FROM created_at) t FROM audit_log "
            f"WHERE (target_type = 'claim' AND target_id = '{cid}') OR (target_type = 'evidence' AND target_id IN ({ev_ids})) "
            "ORDER BY created_at LIMIT 100"
        )
    except (RuntimeError, ValueError):
        return {"error": "database_unreachable"}
    events = story_events(cid, claim, entries, evidence, predictions, jobs, notes, audits)
    return {"id": cid, "case_number": claim.get("case_number"), "direction": claim.get("direction"), "events": events}


def store_ref(value: str) -> tuple[str, str] | None:
    text = (value or "").strip()
    if not text:
        return None
    uid = valid_uuid(text)
    if uid:
        return ("id", uid)
    last = [s for s in re.split(r"[/?#]", text.split("://", 1)[-1]) if s]
    cand = (last[-1] if len(last) > 1 else text).strip().lower().lstrip("@")
    return ("slug", cand) if SLUG.match(cand) else None


def tier(store_raw) -> dict:
    ref = store_ref(store_raw)
    if not ref:
        return {"error": "bad_store"}
    column = "sd.profile_id" if ref[0] == "id" else "sd.slug"
    try:
        found = one(
            "SELECT sd.name, sd.slug, "
            "(SELECT count(*) FROM claims c WHERE c.target_identifier_id = p.identifier_id) claims_total, "
            "(SELECT c.id FROM claims c WHERE c.target_identifier_id = p.identifier_id "
            "ORDER BY (c.visibility = 'public') DESC, c.created_at DESC LIMIT 1) claim_id "
            f"FROM store_details sd JOIN profiles p ON p.id = sd.profile_id WHERE {column} = '{ref[1]}' LIMIT 1"
        )
    except (RuntimeError, ValueError):
        return {"error": "database_unreachable"}
    if not found:
        return {"error": "store_not_found"}
    head = {"name": scrub(found.get("name") or ""), "slug": found.get("slug"), "claims_total": found.get("claims_total", 0)}
    if not found.get("claim_id"):
        return {**head, "error": "no_claim", "hint": "The staff score route needs one dispute about the store."}
    out = None
    err = None
    for persona in ("moderator", "admin"):
        try:
            out = appapi.as_persona(persona, "GET", f"/api/v1/moderation/claims/{found['claim_id']}/score")
            break
        except (appapi.ApiError, OSError, KeyError) as e:
            err = api_error(e)
    if out is None:
        return {**head, **(err or {"error": "app_unreachable"})}
    b = out.get("breakdown") or {}
    facts = {k: b.get(k) for k in ("independent_groups", "reviewed", "under_review", "under_final_review") if k in b}
    return clean(
        {
            **head,
            "tier": out.get("tier"),
            "proposed_tier": out.get("proposed_tier"),
            "candidate_tier": b.get("candidate_tier"),
            "side": out.get("side"),
            "score_version": out.get("score_version"),
            "computed_at": out.get("computed_at"),
            "facts": facts,
            "claims_counted": len(b.get("claims") or []),
            "groups": len(b.get("groups") or []),
            "held_by": b.get("held_by") or [],
            "params": b.get("params") or {},
        }
    )


def ai_calls() -> dict:
    try:
        found = rows(
            "SELECT task, source, model, latency_ms, confidence, target_type, "
            "to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') at FROM ai_predictions ORDER BY created_at DESC LIMIT 50"
        )
    except (RuntimeError, ValueError):
        return {"error": "database_unreachable"}
    return {"calls": [clean(r) for r in found], "missing": ["success", "fallback"]}


def evidence(eid_raw) -> dict:
    eid = valid_uuid(eid_raw)
    if not eid:
        return {"error": "bad_id"}
    out = None
    err = None
    for persona in ("moderator", "admin"):
        try:
            out = appapi.as_persona(persona, "GET", f"/api/v1/moderation/evidence/{eid}")
            break
        except (appapi.ApiError, OSError, KeyError) as e:
            err = api_error(e)
    if out is None:
        return err or {"error": "app_unreachable"}
    ev = out.get("evidence") or {}
    meta = out.get("metadata") or {}
    reading = out.get("reading") or {}
    reds = out.get("redactions") or []
    by_kind: dict[str, int] = {}
    for r in reds:
        key = f"{r.get('kind')}/{r.get('status')}"
        by_kind[key] = by_kind.get(key, 0) + 1
    signs = out.get("signs") or {}
    result = {
        "id": eid,
        "claim_id": out.get("claim_id"),
        "entry_role": out.get("entry_role"),
        "kind": ev.get("kind"),
        "mime": ev.get("mime"),
        "size_bytes": ev.get("size_bytes"),
        "status": ev.get("status"),
        "strength_level": ev.get("strength_level"),
        "uploaded_at": ev.get("uploaded_at"),
        "processing_status": out.get("processing_status") or ev.get("processing_status"),
        "width": out.get("width"),
        "height": out.get("height"),
        "dates": {
            "uploaded_at": ev.get("uploaded_at"),
            "format": meta.get("format"),
            "has_gps": meta.get("has_gps"),
            "exif_fields": sorted((meta.get("exif") or {}).keys())[:20],
        },
        "ocr": {
            "text": scrub(reading.get("text") or "")[:1200],
            "sources": reading.get("sources") or [],
            "counts": {
                "numbers": len(reading.get("phones") or []),
                **{k: len(reading.get(k) or []) for k in ("handles", "links", "dates", "amounts")},
            },
        },
        "checks": [
            {"check": c.get("check"), "kind": c.get("kind"), "quote": scrub(c.get("quote") or "")[:80]} for c in out.get("cited") or []
        ],
        "redactions": by_kind,
        "published": out.get("published"),
        "similar_count": len(out.get("similar") or []),
        "reused_elsewhere": ev.get("reused_elsewhere"),
        "forensics_ratio": signs.get("ratio"),
    }
    return clean(result)


def get(monitor, path: str, q: dict):
    def first(name):
        return (q.get(name) or [""])[0]

    if path == "/api/facts/numbers":
        return numbers()
    if path == "/api/facts/claims":
        return claims_list(first("q"))
    if path == "/api/facts/story":
        return story(first("id"))
    if path == "/api/facts/tier":
        return tier(first("store"))
    if path == "/api/facts/ai":
        return ai_calls()
    if path == "/api/facts/evidence":
        return evidence(first("id"))
    return None


def post(monitor, path: str, body: dict):
    return None
