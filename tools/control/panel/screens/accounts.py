import ast
import urllib.parse

from panel import appapi, demo
from panel.config import ROOT

PREFIX = "accounts"
TAB = {"label": {"fr": "Comptes démo", "en": "Demo accounts"}, "order": 40}

STAFF_ROLES = {"moderator", "admin"}


def _personas() -> list[dict] | None:
    try:
        rows = appapi.call("GET", "/api/v1/dev/personas")
    except (appapi.ApiError, OSError, ValueError):
        return None
    return rows if isinstance(rows, list) else None


def _nicknames() -> dict[str, str]:
    path = ROOT / "backend" / "app" / "demo" / "personas.py"
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (OSError, SyntaxError):
        return {}
    for node in tree.body:
        target = node.target if isinstance(node, ast.AnnAssign) else (node.targets[0] if isinstance(node, ast.Assign) else None)
        if isinstance(target, ast.Name) and target.id == "NICKNAMES" and node.value is not None:
            try:
                return ast.literal_eval(node.value)
            except ValueError:
                return {}
    return {}


def nickname(key: str, table: dict[str, str]) -> str:
    return table.get(key) or key.removeprefix("buyer_").replace("_owner", ".shop")


def _row(p: dict, table: dict[str, str] | None = None) -> dict:
    can = bool(p.get("can_sign_in"))
    key = p.get("key")
    return {
        "key": key,
        "label": p.get("label"),
        "kind": p.get("kind"),
        "role": p.get("role"),
        "nickname": p.get("nickname") or nickname(key, table if table is not None else {}),
        "can_sign_in": can,
        "has_account": p.get("account") is not None,
        "staff": p.get("role") in STAFF_ROLES,
        "open_url": demo.open_url(key, None) if can else None,
    }


def _limit(q: dict) -> int:
    try:
        n = int((q.get("limit") or ["5"])[0])
    except ValueError:
        n = 5
    return max(1, min(20, n))


def get(monitor, path: str, q: dict):
    rows = _personas()
    if rows is None:
        return {"error": "api_down"}
    if path == "/api/accounts":
        table = _nicknames()
        return [_row(p, table) for p in rows]
    if path == "/api/accounts/inbox":
        key = (q.get("key") or [""])[0]
        if key not in {p.get("key") for p in rows}:
            return {"error": "unknown_persona"}
        qs = urllib.parse.urlencode({"persona": key, "limit": _limit(q)})
        try:
            msgs = appapi.call("GET", f"/api/v1/dev/inbox?{qs}")
        except (appapi.ApiError, OSError, ValueError):
            return {"error": "api_down"}
        if not isinstance(msgs, list):
            return {"error": "api_down"}
        return [{"at": m.get("at"), "channel": m.get("channel"), "text": m.get("text")} for m in msgs]
    return None
