import json
import time
import uuid

from panel import config, journal

PREFIX = "prep"
TAB = {"label": {"fr": "Préparer le jury", "en": "Jury prep"}, "order": 96}

TOPICS = ("product", "privacy", "ai", "architecture", "security", "data", "demo", "limits")
MAX_BOX = 5

MAP = {
    "boxes": [
        {
            "key": "website",
            "label": {"fr": "Site web (Next.js)", "en": "Website (Next.js)"},
            "folder": "frontend",
            "piece": "website",
            "atlas": "map-screens.md",
            "x": 20,
            "y": 20,
            "w": 190,
            "h": 64,
        },
        {
            "key": "phone",
            "label": {"fr": "Application téléphone (Expo)", "en": "Phone app (Expo)"},
            "folder": "mobile",
            "piece": "expo",
            "atlas": "map-screens.md",
            "x": 20,
            "y": 130,
            "w": 190,
            "h": 64,
        },
        {
            "key": "api",
            "label": {"fr": "API (FastAPI)", "en": "API (FastAPI)"},
            "folder": "backend/app/api",
            "piece": "api",
            "atlas": "map-api.md",
            "x": 300,
            "y": 75,
            "w": 190,
            "h": 64,
        },
        {
            "key": "worker",
            "label": {"fr": "Worker (arq)", "en": "Worker (arq)"},
            "folder": "backend/app/workers",
            "piece": "worker",
            "atlas": "map-services.md",
            "x": 580,
            "y": 75,
            "w": 190,
            "h": 64,
        },
        {
            "key": "postgres",
            "label": {"fr": "Postgres", "en": "Postgres"},
            "folder": "backend/app/models",
            "piece": "postgres",
            "atlas": "map-database.md",
            "x": 300,
            "y": 250,
            "w": 190,
            "h": 64,
        },
        {
            "key": "redis",
            "label": {"fr": "Redis", "en": "Redis"},
            "folder": "backend/app/redis_client.py",
            "piece": "redis",
            "atlas": "map-services.md",
            "x": 440,
            "y": 160,
            "w": 150,
            "h": 56,
        },
        {
            "key": "storage",
            "label": {"fr": "SeaweedFS (S3)", "en": "SeaweedFS (S3)"},
            "folder": "backend/app/storage.py",
            "piece": "storage",
            "atlas": "map-services.md",
            "x": 20,
            "y": 250,
            "w": 190,
            "h": 64,
        },
        {
            "key": "ai",
            "label": {"fr": "Fournisseurs d'IA (externes, option)", "en": "AI providers (external, optional)"},
            "folder": "backend/app/services/ai",
            "piece": None,
            "atlas": "map-services.md",
            "x": 580,
            "y": 250,
            "w": 190,
            "h": 64,
        },
        {
            "key": "models",
            "label": {"fr": "Modèles locaux", "en": "Local models"},
            "folder": "backend/app/services/ai/data",
            "piece": None,
            "atlas": "map-services.md",
            "x": 580,
            "y": 360,
            "w": 190,
            "h": 56,
        },
    ],
    "arrows": [
        {"from": "website", "to": "api", "label": {"fr": "proxy /api/v1", "en": "/api/v1 proxy"}},
        {"from": "phone", "to": "api", "label": {"fr": "/api/v1", "en": "/api/v1"}},
        {"from": "api", "to": "postgres", "label": {"fr": "données + outbox", "en": "data + outbox"}},
        {"from": "api", "to": "redis", "label": {"fr": "codes, limites", "en": "codes, limits"}},
        {"from": "api", "to": "storage", "label": {"fr": "preuves (S3)", "en": "evidence (S3)"}},
        {"from": "postgres", "to": "redis", "label": {"fr": "outbox → tâches", "en": "outbox → jobs"}},
        {"from": "redis", "to": "worker", "label": {"fr": "tâches arq", "en": "arq jobs"}},
        {"from": "worker", "to": "ai", "label": {"fr": "analyse (option)", "en": "analysis (optional)"}},
        {"from": "worker", "to": "models", "label": {"fr": "analyse locale", "en": "local analysis"}},
    ],
    "size": {"w": 800, "h": 440},
}


def questions_path():
    return config.DATA / "questions.json"


def user_path():
    return config.VAR / "questions.json"


def cards_path():
    return config.VAR / "flashcards.json"


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(path)


def merge(base: list, mine: list) -> list:
    out = {q["id"]: dict(q) for q in base}
    order = [q["id"] for q in base]
    for q in mine:
        qid = q.get("id")
        if not qid:
            continue
        if qid not in out:
            order.append(qid)
            out[qid] = {}
        out[qid].update(q)
    return [out[i] for i in order]


def load_questions() -> list:
    return merge(read_json(questions_path(), []), read_json(user_path(), []))


def review_box(state: dict, knew: bool, now: float | None = None) -> dict:
    box = min(MAX_BOX, int(state.get("box", 1)) + 1) if knew else 1
    return {"box": box, "seen": int(state.get("seen", 0)) + 1, "last": now if now is not None else time.time()}


def clean_text(d) -> dict | None:
    if not isinstance(d, dict):
        return None
    out = {}
    for lang in ("fr", "en"):
        v = d.get(lang)
        if isinstance(v, str):
            out[lang] = v.strip()[:4000]
    return out or None


def save_mine(item: dict):
    mine = read_json(user_path(), [])
    for i, q in enumerate(mine):
        if q.get("id") == item["id"]:
            mine[i] = {**q, **item}
            break
    else:
        mine.append(item)
    write_json(user_path(), mine)


def get(monitor, path: str, q: dict):
    if path == "/api/prep/questions":
        cards = read_json(cards_path(), {})
        rows = []
        for item in load_questions():
            rows.append({**item, "card": cards.get(item["id"], {"box": 1, "seen": 0, "last": None})})
        return {"questions": rows, "topics": list(TOPICS)}
    if path == "/api/prep/map":
        return MAP
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/prep/answer":
        qid = str(body.get("id", ""))
        known = {q["id"] for q in load_questions()}
        a = clean_text(body.get("a"))
        if qid not in known or not a:
            return {"error": "bad_request"}
        item = {"id": qid, "a": a, "draft": False}
        qq = clean_text(body.get("q"))
        if qq:
            item["q"] = qq
        if body.get("topic") in TOPICS:
            item["topic"] = body["topic"]
        save_mine(item)
        journal.write("prep.answer", "ok", qid)
        return {"ok": True}
    if path == "/api/prep/new":
        qq = clean_text(body.get("q"))
        a = clean_text(body.get("a")) or {"fr": "", "en": ""}
        if not qq:
            return {"error": "bad_request"}
        topic = body.get("topic") if body.get("topic") in TOPICS else "product"
        qid = "u" + uuid.uuid4().hex[:8]
        save_mine({"id": qid, "topic": topic, "q": qq, "a": a, "source": "", "draft": False})
        journal.write("prep.new", "ok", qid)
        return {"ok": True, "id": qid}
    if path == "/api/prep/review":
        qid = str(body.get("id", ""))
        if qid not in {q["id"] for q in load_questions()}:
            return {"error": "bad_request"}
        cards = read_json(cards_path(), {})
        cards[qid] = review_box(cards.get(qid, {}), bool(body.get("knew")))
        write_json(cards_path(), cards)
        return {"ok": True, "card": cards[qid]}
    return None
