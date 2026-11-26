import os
import re
import time
from pathlib import Path

from panel import appapi, config, journal, system

PREFIX = "settings"
TAB = {"label": {"fr": "Réglages", "en": "Settings"}, "order": 80}

SECRET_WORDS = ("PASSWORD", "SECRET", "KEY", "TOKEN")
SMS_VALUES = ("console", "whatsapp", "android_gateway")
SWITCHES = {"SMS_PROVIDER": SMS_VALUES, "AI_ENABLED": ("true", "false")}
KEEP_BACKUPS = 10
KEY_RE = re.compile(r"^[A-Za-z0-9_.\-]+$")


def type_of(value) -> str:
    if isinstance(value, bool):
        return "bool"
    if isinstance(value, int):
        return "int"
    if isinstance(value, float):
        return "float"
    if isinstance(value, str):
        return "str"
    if isinstance(value, list):
        return "list"
    if isinstance(value, dict):
        return "dict"
    return "other"


def type_ok(value, default) -> bool:
    want = type_of(default)
    got = type_of(value)
    if want == "float":
        return got in ("int", "float")
    return want == got


def is_secret(name: str) -> bool:
    up = name.upper()
    return any(w in up for w in SECRET_WORDS)


def err_of(e) -> dict:
    if isinstance(e, appapi.ApiError):
        return {"error": f"HTTP {e.status}", "detail": e.body}
    return {"error": "api_down"}


def list_rows():
    return appapi.as_persona("admin", "GET", "/api/v1/admin/settings")


def get_rows() -> dict:
    try:
        raw = list_rows()
    except (appapi.ApiError, OSError) as e:
        return err_of(e)
    rows = []
    for r in raw:
        key = r.get("key", "")
        rows.append(
            {
                "key": key,
                "value": r.get("value"),
                "default": r.get("default"),
                "overridden": bool(r.get("overridden")),
                "updated_at": r.get("updated_at"),
                "type": type_of(r.get("default")),
                "group": key.split("_", 1)[0],
            }
        )
    return {"rows": rows}


def valid_key(key) -> bool:
    return isinstance(key, str) and bool(KEY_RE.match(key))


def set_value(body: dict) -> dict:
    key = body.get("key")
    if not valid_key(key) or "value" not in body:
        return {"error": "bad_request"}
    value = body["value"]
    try:
        current = {r["key"]: r for r in list_rows()}
    except (appapi.ApiError, OSError) as e:
        return err_of(e)
    row = current.get(key)
    if row is None:
        return {"error": "unknown_key"}
    if not type_ok(value, row.get("default")):
        return {"error": "wrong_type", "expected": type_of(row.get("default"))}
    detail = "" if is_secret(key) else f"{key} changed"
    try:
        out = appapi.as_persona("admin", "PUT", f"/api/v1/admin/settings/{key}", {"value": value})
    except (appapi.ApiError, OSError) as e:
        res = err_of(e)
        journal.write(f"setting {key}", "failed", res["error"], ok=False)
        return res
    journal.write(f"setting {key}", "changed", detail)
    return {"ok": True, "settings": out}


def reset_value(body: dict) -> dict:
    key = body.get("key")
    if not valid_key(key):
        return {"error": "bad_request"}
    try:
        out = appapi.as_persona("admin", "DELETE", f"/api/v1/admin/settings/{key}")
    except (appapi.ApiError, OSError) as e:
        res = err_of(e)
        journal.write(f"setting {key}", "failed", res["error"], ok=False)
        return res
    journal.write(f"setting {key}", "reset to default")
    return {"ok": True, "settings": out}


def env_info(path: Path | None = None) -> dict:
    values = system.read_env(path or config.ROOT / ".env")
    keys = [{"name": k, "set": bool(v)} for k, v in values.items()]
    sms = values.get("SMS_PROVIDER", "")
    ai = values.get("AI_ENABLED", "").strip().lower()
    return {
        "keys": keys,
        "switches": {
            "SMS_PROVIDER": sms if sms in SMS_VALUES else "other",
            "AI_ENABLED": "false" if ai in ("false", "0", "off", "no", "n", "f") else "true",
        },
    }


def backup_env(path: Path, backup_dir: Path) -> Path:
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    target = backup_dir / f"env-{stamp}"
    n = 1
    while target.exists():
        n += 1
        target = backup_dir / f"env-{stamp}-{n}"
    data = path.read_bytes() if path.exists() else b""
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    os.chmod(target, 0o600)
    old = sorted(backup_dir.glob("env-*"), key=lambda p: (p.stat().st_mtime, p.name))
    for p in old[:-KEEP_BACKUPS]:
        p.unlink(missing_ok=True)
    return target


def set_env(path: Path, backup_dir: Path, body: dict) -> dict:
    name = body.get("name")
    value = body.get("value")
    if body.get("confirm") is not True:
        return {"error": "not_confirmed"}
    if name not in SWITCHES or value not in SWITCHES[name]:
        return {"error": "refused"}
    backup_env(path, backup_dir)
    text = path.read_bytes().decode("utf-8", errors="surrogateescape") if path.exists() else ""
    lines = text.splitlines(keepends=True)
    done = False
    for i, ln in enumerate(lines):
        s = ln.strip()
        if s.startswith("#") or "=" not in s:
            continue
        if s.split("=", 1)[0].strip() == name:
            ending = ln[len(ln.rstrip("\r\n")) :]
            lines[i] = f"{name}={value}{ending}"
            done = True
            break
    if not done:
        if lines and not lines[-1].endswith("\n"):
            lines[-1] += "\n"
        lines.append(f"{name}={value}\n")
    mode = path.stat().st_mode & 0o777 if path.exists() else 0o600
    tmp = path.with_name(path.name + ".panel-tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    with os.fdopen(fd, "wb") as f:
        f.write("".join(lines).encode("utf-8", errors="surrogateescape"))
    os.replace(tmp, path)
    journal.write(f"env {name}", f"changed to {value}")
    return {"ok": True, "restart": ["api", "worker"]}


def get(monitor, path: str, q: dict):
    if path == "/api/settings":
        return get_rows()
    if path == "/api/settings/env":
        return env_info()
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/settings/set":
        return set_value(body)
    if path == "/api/settings/reset":
        return reset_value(body)
    if path == "/api/settings/env":
        return set_env(config.ROOT / ".env", config.VAR / "env-backups", body)
    return None
