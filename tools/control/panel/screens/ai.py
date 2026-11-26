import os
import re
import urllib.parse

from panel import journal, system
from panel.config import ROOT, child_env

PREFIX = "ai"
TAB = {"label": {"fr": "Connecter une IA", "en": "Connect an AI"}, "order": 90}
CREATE_WORD = "CREER"
NAME = re.compile(r"^[a-z_][a-z0-9_]{2,40}$")


def settings() -> dict:
    env = system.read_env()
    url = env.get("AI_READONLY_DATABASE_URL", "")
    user = env.get("AI_READONLY_DB_USER", "")
    parsed = urllib.parse.urlparse(url) if url else None
    return {
        "user": user,
        "url_set": bool(url),
        "url_user": (parsed.username or "") if parsed else "",
        "password": urllib.parse.unquote(parsed.password or "") if parsed else "",
        "db": (parsed.path or "/").lstrip("/") if parsed else "",
        "host": parsed.hostname if parsed else "",
        "port": parsed.port if parsed else None,
    }


def problems(s: dict) -> list[str]:
    out = []
    if not s["user"]:
        out.append("user_empty")
    elif not NAME.match(s["user"]):
        out.append("user_invalid")
    if not s["url_set"]:
        out.append("url_empty")
    else:
        if s["url_user"] != s["user"]:
            out.append("url_user_mismatch")
        if len(s["password"]) < 12:
            out.append("password_short")
        if s["db"] and s["db"] != system.db_name():
            out.append("db_mismatch")
    return out


def admin_sql(sql: str) -> system.Result:
    env = system.read_env()
    return system.run(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "postgres",
            "psql",
            "-U",
            env.get("POSTGRES_USER", "trustlink"),
            "-d",
            system.db_name(),
            "-v",
            "ON_ERROR_STOP=1",
            "-q",
            "-f",
            "-",
        ],
        timeout=60,
        stdin=sql,
    )


def role_state(user: str) -> dict:
    if not user or not NAME.match(user):
        return {"exists": False}
    r = system.psql(f"SELECT rolcanlogin, rolsuper FROM pg_roles WHERE rolname = '{user}'")
    line = r.out.strip()
    if not line:
        return {"exists": False}
    can_login, superuser = line.split("|")
    return {"exists": True, "login": can_login == "t", "superuser": superuser == "t"}


def literal(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def create(confirm: str) -> dict:
    if confirm != CREATE_WORD:
        return {"ok": False, "error": "confirm", "word": CREATE_WORD}
    s = settings()
    bad = problems(s)
    if bad:
        return {"ok": False, "error": "settings", "problems": bad}
    user, db = s["user"], system.db_name()
    exists = role_state(user)["exists"]
    head = (
        f"ALTER ROLE {user} WITH LOGIN PASSWORD {literal(s['password'])};"
        if exists
        else f"CREATE ROLE {user} WITH LOGIN PASSWORD {literal(s['password'])};"
    )
    sql = "\n".join(
        [
            head,
            f"ALTER ROLE {user} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;",
            f"ALTER ROLE {user} SET default_transaction_read_only = on;",
            f'GRANT CONNECT ON DATABASE "{db}" TO {user};',
            f"GRANT USAGE ON SCHEMA public TO {user};",
            f"GRANT SELECT ON ALL TABLES IN SCHEMA public TO {user};",
            f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO {user};",
        ]
    )
    r = admin_sql(sql)
    detail = (r.out + r.err).replace(s["password"], "***")[-400:]
    journal.write(f"ai read-only user {user}", "ok" if r.ok else f"exit {r.code}", detail, ok=r.ok)
    return {"ok": r.ok, "detail": detail}


def toggle(on: bool) -> dict:
    user = settings()["user"]
    if not role_state(user)["exists"]:
        return {"ok": False, "error": "no_role"}
    r = admin_sql(f"ALTER ROLE {user} WITH {'LOGIN' if on else 'NOLOGIN'};")
    journal.write(f"ai read-only user {user}", "on" if on else "off", ok=r.ok)
    return {"ok": r.ok}


def as_reader(sql: str | list[str], s: dict) -> system.Result:
    env = child_env({"PGPASSWORD": s["password"]})
    statements = [sql] if isinstance(sql, str) else sql
    cmd = [
        "docker",
        "compose",
        "exec",
        "-T",
        "-e",
        "PGPASSWORD",
        "postgres",
        "psql",
        "-h",
        "127.0.0.1",
        "-U",
        s["user"],
        "-d",
        system.db_name(),
    ]
    cmd += ["-tA", "-v", "ON_ERROR_STOP=1"]
    for statement in statements:
        cmd += ["-c", statement]
    return system.run(cmd, timeout=30, env=env)


def check() -> dict:
    s = settings()
    if problems(s) or not role_state(s["user"])["exists"]:
        return {"ok": False, "error": "not_ready"}
    read = as_reader("SELECT count(*) FROM claims", s)
    write = as_reader("CREATE TABLE ai_write_probe (x int)", s)
    update = as_reader(["SET default_transaction_read_only = off", "UPDATE settings SET key = key WHERE false"], s)

    def clean(r: system.Result) -> str:
        return (r.out + r.err).replace(s["password"], "***")[-200:]

    result = {
        "can_read": read.ok,
        "read_detail": clean(read),
        "write_refused": not write.ok,
        "write_detail": clean(write),
        "update_refused": not update.ok,
        "update_detail": clean(update),
    }
    result["ok"] = result["can_read"] and result["write_refused"] and result["update_refused"]
    if write.ok:
        admin_sql("DROP TABLE IF EXISTS ai_write_probe;")
    journal.write(
        "ai read-only check",
        "ok" if result["ok"] else "PROBLEM",
        f"read={read.ok} write_refused={not write.ok} update_refused={not update.ok}",
        ok=result["ok"],
    )
    return result


def snippets(s: dict) -> dict:
    host = s["host"] or "127.0.0.1"
    port = s["port"] or 5432
    return {
        "psql": 'psql "$AI_READONLY_DATABASE_URL"',
        "claude": 'claude mcp add trustlink-db -- npx -y @modelcontextprotocol/server-postgres "$AI_READONLY_DATABASE_URL"',
        "codex": '[mcp_servers.trustlink-db]\ncommand = "npx"\nargs = ["-y", "@modelcontextprotocol/server-postgres", "${AI_READONLY_DATABASE_URL}"]',
        "env_lines": f"AI_READONLY_DB_USER=ai_reader\nAI_READONLY_DATABASE_URL=postgresql://ai_reader:<a long password>@{host}:{port}/{system.db_name()}",
        "export": "set -a; . ./.env; set +a",
    }


def get(monitor, path: str, q: dict):
    if path == "/api/ai":
        s = settings()
        return {
            "user": s["user"],
            "url_set": s["url_set"],
            "problems": problems(s),
            "role": role_state(s["user"]),
            "db": system.db_name(),
            "snippets": snippets(s),
            "docker": os.path.exists("/var/run/docker.sock"),
            "root": str(ROOT),
        }
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/ai/create":
        return create(str(body.get("confirm", "")))
    if path == "/api/ai/toggle":
        return toggle(bool(body.get("on")))
    if path == "/api/ai/check":
        return check()
    return None
