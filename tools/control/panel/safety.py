import hashlib
import hmac
import json
import secrets
import time

from panel import journal
from panel.config import VAR


def path():
    return VAR / "safety.json"


def state() -> dict:
    data = {"freeze": False, "freeze_since": None, "pin_hash": None, "pin_salt": None}
    if path().exists():
        try:
            data.update(json.loads(path().read_text(encoding="utf-8")))
        except (OSError, json.JSONDecodeError):
            pass
    return data


def save(data: dict) -> None:
    VAR.mkdir(parents=True, exist_ok=True)
    path().write_text(json.dumps(data), encoding="utf-8")
    path().chmod(0o600)


def frozen() -> bool:
    return bool(state().get("freeze"))


def refuse_if_frozen(action: str) -> dict | None:
    if not frozen():
        return None
    journal.write(f"refused while frozen: {action}", "frozen", ok=False)
    return {
        "ok": False,
        "error": "frozen",
        "message": {"fr": "Gel du jour de démo actif : cette action est bloquée.", "en": "Demo-day freeze is on: this action is blocked."},
    }


def set_freeze(on: bool) -> dict:
    data = state()
    data["freeze"] = on
    data["freeze_since"] = time.time() if on else None
    save(data)
    journal.write("demo-day freeze", "on" if on else "off")
    return {"ok": True, "freeze": on}


TOKENS: dict[str, float] = {}
TOKEN_HOURS = 12
OPEN_POSTS = ("/api/safety/unlock", "/api/stage/")


def _hash(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 200_000).hex()


def locked() -> bool:
    return bool(state().get("pin_hash"))


def token_ok(token: str | None) -> bool:
    now = time.time()
    for t, exp in list(TOKENS.items()):
        if exp < now:
            TOKENS.pop(t, None)
    return bool(token) and token in TOKENS


def allowed(path: str, token: str | None) -> bool:
    if not locked() or path.startswith(OPEN_POSTS):
        return True
    return token_ok(token)


def valid_pin(pin) -> bool:
    return isinstance(pin, str) and pin.isdigit() and 4 <= len(pin) <= 12


def set_pin(pin, old=None) -> dict:
    data = state()
    if data.get("pin_hash") and not check_pin(old):
        return {"ok": False, "error": "wrong_pin"}
    if not valid_pin(pin):
        return {"ok": False, "error": "bad_pin"}
    salt = secrets.token_hex(16)
    data["pin_salt"], data["pin_hash"] = salt, _hash(pin, salt)
    save(data)
    TOKENS.clear()
    journal.write("panel PIN", "set")
    return {"ok": True, **unlock(pin)}


def check_pin(pin) -> bool:
    data = state()
    if not data.get("pin_hash") or not isinstance(pin, str):
        return False
    return hmac.compare_digest(_hash(pin, data["pin_salt"]), data["pin_hash"])


def unlock(pin) -> dict:
    if not check_pin(pin):
        journal.write("panel unlock", "wrong PIN", ok=False)
        time.sleep(1)
        return {"ok": False, "error": "wrong_pin"}
    token = secrets.token_urlsafe(24)
    TOKENS[token] = time.time() + TOKEN_HOURS * 3600
    return {"ok": True, "token": token}


def lock_now() -> dict:
    TOKENS.clear()
    journal.write("panel locked", "ok")
    return {"ok": True}


def clear_pin(pin) -> dict:
    if not check_pin(pin):
        return {"ok": False, "error": "wrong_pin"}
    data = state()
    data["pin_hash"] = data["pin_salt"] = None
    save(data)
    TOKENS.clear()
    journal.write("panel PIN", "removed")
    return {"ok": True}
