import json
import threading
from datetime import datetime
from pathlib import Path

from panel.config import VAR

_lock = threading.Lock()


def path() -> Path:
    return VAR / "journal.jsonl"


def write(action: str, result: str, detail: str = "", ok: bool = True) -> dict:
    entry = {
        "at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "action": action,
        "result": result,
        "ok": ok,
        "detail": detail[-2000:],
    }
    with _lock:
        VAR.mkdir(parents=True, exist_ok=True)
        with path().open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    return entry


def tail(n: int = 200) -> list[dict]:
    p = path()
    if not p.exists():
        return []
    lines = p.read_text(encoding="utf-8", errors="replace").splitlines()[-n:]
    out = []
    for ln in reversed(lines):
        try:
            out.append(json.loads(ln))
        except json.JSONDecodeError:
            continue
    return out
