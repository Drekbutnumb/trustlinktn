import json
import os
import subprocess
import threading
import time
from pathlib import Path

from panel import config, journal, safety

PREFIX = "words"
TAB = {"label": {"fr": "Mots", "en": "Words"}, "order": 75}

LANGS = ("fr", "ar", "en")
PAGE_SIZE = 100
LOG_LINES = 40

MESSAGES_DIR = config.ROOT / "frontend" / "messages"

STEPS = {
    "merge": {"cmd": ["node", "scripts/merge-messages.mjs"], "dir": "frontend", "frozen": True},
    "sync": {"cmd": ["pnpm", "sync"], "dir": "mobile", "frozen": True},
    "words": {"cmd": ["pnpm", "words"], "dir": "mobile", "frozen": True},
    "check": {"cmd": ["pnpm", "check"], "dir": "frontend", "frozen": False},
}

_lock = threading.RLock()
_current: dict | None = None


def lang_path(lang: str) -> Path:
    return MESSAGES_DIR / f"{lang}.json"


def load(lang: str) -> dict:
    p = lang_path(lang)
    if not p.exists():
        return {}
    data = json.loads(p.read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else {}


def dump(data: dict) -> str:
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def flatten(data: dict, prefix: str = "") -> dict[str, str]:
    out = {}
    for k, v in data.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(flatten(v, key + "."))
        elif isinstance(v, str):
            out[key] = v
    return out


def table() -> dict[str, dict[str, str]]:
    flat = {lang: flatten(load(lang)) for lang in LANGS}
    keys = []
    seen = set()
    for lang in LANGS:
        for k in flat[lang]:
            if k not in seen:
                seen.add(k)
                keys.append(k)
    return {k: {lang: flat[lang].get(k, "") for lang in LANGS} for k in keys}


def to_int(value, default: int) -> int:
    try:
        return max(1, int(value))
    except (TypeError, ValueError):
        return default


def first(q: dict, name: str) -> str:
    v = q.get(name) or [""]
    return v[0]


def get_words(q: dict) -> dict:
    rows_all = table()
    namespaces = sorted({k.split(".", 1)[0] for k in rows_all})
    counts = {lang: sum(1 for v in rows_all.values() if not v[lang].strip()) for lang in LANGS}
    text = first(q, "q").strip().lower()
    ns = first(q, "ns").strip()
    only_missing = first(q, "missing") in ("1", "true")
    rows = []
    for key, v in rows_all.items():
        missing = [lang for lang in LANGS if not v[lang].strip()]
        if ns and key.split(".", 1)[0] != ns:
            continue
        if only_missing and not missing:
            continue
        if text and text not in key.lower() and not any(text in v[lang].lower() for lang in LANGS):
            continue
        rows.append({"key": key, "fr": v["fr"], "ar": v["ar"], "en": v["en"], "missing": missing})
    page = to_int(first(q, "page"), 1)
    pages = max(1, -(-len(rows) // PAGE_SIZE))
    page = min(page, pages)
    start = (page - 1) * PAGE_SIZE
    return {
        "rows": rows[start : start + PAGE_SIZE],
        "total": len(rows),
        "page": page,
        "pages": pages,
        "page_size": PAGE_SIZE,
        "namespaces": namespaces,
        "missing_counts": counts,
    }


def set_word(body: dict) -> dict:
    key = body.get("key")
    lang = body.get("lang")
    value = body.get("value")
    if not isinstance(key, str) or not key or lang not in LANGS or not isinstance(value, str):
        return {"ok": False, "error": "bad_request"}
    res = safety.refuse_if_frozen("edit words")
    if res is not None:
        return res
    if key not in table():
        return {"ok": False, "error": "unknown_key"}
    p = lang_path(lang)
    if p.exists():
        original = p.read_text(encoding="utf-8")
        data = json.loads(original)
        if dump(data) != original:
            return {"ok": False, "error": "format"}
    else:
        data = {}
    parts = key.split(".")
    node = data
    for part in parts[:-1]:
        nxt = node.get(part)
        if nxt is None:
            nxt = node[part] = {}
        if not isinstance(nxt, dict):
            return {"ok": False, "error": "conflict"}
        node = nxt
    if isinstance(node.get(parts[-1]), dict):
        return {"ok": False, "error": "conflict"}
    node[parts[-1]] = value
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(dump(data), encoding="utf-8")
    os.replace(tmp, p)
    journal.write(f"words {key} [{lang}]", "saved", value)
    return {"ok": True, "key": key, "lang": lang}


def log_path(step: str) -> Path:
    d = config.VAR / "words"
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{step}.log"


def step_cwd(step: str) -> Path:
    return config.ROOT / STEPS[step]["dir"]


def tail_lines(path: Path, n: int = LOG_LINES) -> list[str]:
    try:
        return path.read_text(encoding="utf-8", errors="replace").splitlines()[-n:]
    except OSError:
        return []


def _watch(run: dict, proc) -> None:
    code = proc.wait()
    with _lock:
        run["code"] = code
        run["ended"] = time.time()
        run["running"] = False
    journal.write(f"words {run['step']}", f"exit {code}", " ".join(run["cmd"]), ok=code == 0)


def public(run: dict | None) -> dict | None:
    if run is None:
        return None
    out = {k: v for k, v in run.items() if k != "proc"}
    out["lines"] = tail_lines(Path(run["log"]))
    return out


def start(step: str) -> dict:
    global _current
    spec = STEPS[step]
    cmd = list(spec["cmd"])
    log = log_path(step)
    with log.open("wb") as fh:
        fh.write(f"$ {' '.join(cmd)}\n".encode())
        fh.flush()
        try:
            proc = subprocess.Popen(
                cmd,
                cwd=str(step_cwd(step)),
                stdout=fh,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
                env=config.child_env(),
                start_new_session=True,
            )
        except OSError as e:
            fh.write(f"{e}\n".encode())
            run = {"step": step, "cmd": cmd, "log": str(log), "started": time.time(), "ended": time.time(), "running": False, "code": 127}
            _current = run
            journal.write(f"words {step}", "exit 127", str(e), ok=False)
            return run
    run = {"step": step, "cmd": cmd, "log": str(log), "started": time.time(), "ended": None, "running": True, "code": None, "proc": proc}
    _current = run
    threading.Thread(target=_watch, args=(run, proc), daemon=True).start()
    journal.write(f"words {step}", "started", " ".join(cmd))
    return run


def run_step(body: dict) -> dict:
    step = body.get("step")
    if step not in STEPS:
        return {"ok": False, "error": "bad_step"}
    if STEPS[step]["frozen"]:
        res = safety.refuse_if_frozen(f"words {step}")
        if res is not None:
            return res
    with _lock:
        if _current is not None and _current.get("running"):
            return {"ok": False, "error": "busy", "current": public(_current)}
        run = start(step)
    return {"ok": True, "run": public(run)}


def get(monitor, path: str, q: dict):
    if path == "/api/words":
        return get_words(q)
    if path == "/api/words/run":
        with _lock:
            return {"run": public(_current), "steps": {k: {"cmd": v["cmd"], "dir": v["dir"]} for k, v in STEPS.items()}}
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/words/set":
        return set_word(body)
    if path == "/api/words/run":
        return run_step(body)
    return None
