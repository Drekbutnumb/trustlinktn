import ast
import importlib
import inspect
import json
import logging
import os
import pkgutil
import re
import sys
from pathlib import Path

BACKEND = Path(sys.argv[1]).resolve()
ROOT = BACKEND.parent
sys.path.insert(0, str(BACKEND))
os.environ["TRUSTLINK_AUTOSTART"] = "0"
PLACEHOLDERS = {
    "POSTGRES_USER": "atlas",
    "POSTGRES_PASSWORD": "atlas-placeholder",
    "POSTGRES_DB": "atlas",
    "REDIS_PASSWORD": "atlas-placeholder",
    "S3_ACCESS_KEY": "atlas-placeholder",
    "S3_SECRET_KEY": "atlas-placeholder",
    "IDENTIFIER_HMAC_KEY": "atlas-placeholder",
    "ENCRYPTION_KEYS": "1:atlas-placeholder",
    "JWT_SECRET": "atlas-placeholder",
}
os.environ.update(PLACEHOLDERS)

SENSITIVE = re.compile(r"(hmac|encrypted|cipher|_enc$|key_id|key_version|password_hash|token_hash)")
CHECK_IN = re.compile(r"^\s*\(?\s*([a-z_]+)\s+IN\s*\((.*)\)\s*\)?\s*$", re.IGNORECASE | re.DOTALL)
ERRORS = re.compile(r"`?(\d{3})\s+([a-z][a-z0-9_]*)`?")


def rel(path: str | None) -> str | None:
    if not path:
        return None
    try:
        return str(Path(path).resolve().relative_to(ROOT))
    except ValueError:
        return None


def source_of(obj) -> tuple[str | None, int | None]:
    try:
        return rel(inspect.getsourcefile(obj)), inspect.getsourcelines(obj)[1]
    except (TypeError, OSError):
        return None, None


def tables() -> list[dict]:
    import app.models

    for m in pkgutil.iter_modules(app.models.__path__):
        importlib.import_module(f"app.models.{m.name}")
    from app.db import Base

    classes = {}
    for mapper in Base.registry.mappers:
        cls = mapper.class_
        if getattr(cls, "__table__", None) is not None:
            classes[cls.__table__.name] = cls
    out = []
    for name, table in sorted(Base.metadata.tables.items()):
        cls = classes.get(name)
        file, line = source_of(cls) if cls else (None, None)
        allowed = {}
        for c in table.constraints:
            sql = getattr(c, "sqltext", None)
            m = CHECK_IN.match(str(sql)) if sql is not None else None
            if m:
                values = re.findall(r"'([^']*)'", m.group(2))
                if values:
                    allowed[m.group(1)] = values
        columns = []
        for col in table.columns:
            try:
                from sqlalchemy.dialects import postgresql

                ctype = col.type.compile(dialect=postgresql.dialect())
            except (NotImplementedError, AttributeError, TypeError):
                ctype = type(col.type).__name__
            columns.append(
                {
                    "name": col.name,
                    "type": ctype,
                    "nullable": bool(col.nullable),
                    "pk": bool(col.primary_key),
                    "fk": sorted(f"{fk.column.table.name}.{fk.column.name}" for fk in col.foreign_keys),
                    "sensitive": bool(SENSITIVE.search(col.name)) or ctype.startswith("BYTEA"),
                    "allowed": allowed.get(col.name),
                }
            )
        pk = [c.name for c in table.primary_key.columns]
        lookup = len(pk) == 1 and pk[0] == "code" and str(table.c.code.type).startswith("VARCHAR")
        out.append(
            {
                "name": name,
                "class": cls.__name__ if cls else None,
                "module": cls.__module__.removeprefix("app.models.") if cls else None,
                "file": file,
                "line": line,
                "columns": columns,
                "primary_key": pk,
                "lookup": lookup,
                "indexes": len(table.indexes),
            }
        )
    return out


def module_imports(tree: ast.Module) -> dict[str, str]:
    names = {}
    for node in tree.body:
        if isinstance(node, ast.ImportFrom) and node.module:
            for a in node.names:
                names[a.asname or a.name] = f"{node.module}.{a.name}"
        elif isinstance(node, ast.Import):
            for a in node.names:
                names[a.asname or a.name.split(".")[0]] = a.name
    return names


def module_aliases(tree: ast.Module) -> dict[str, set[str]]:
    out = {}
    for node in tree.body:
        target = None
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            target, value = node.targets[0].id, node.value
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.value is not None:
            target, value = node.target.id, node.value
        if target:
            out[target] = {n.id for n in ast.walk(value) if isinstance(n, ast.Name)}
    return out


def service_of(full: str) -> str | None:
    if not full.startswith("app.services."):
        return None
    base = BACKEND / "app" / "services"
    keep = []
    for p in full.removeprefix("app.services.").split("."):
        if (base / p).is_dir():
            base = base / p
            keep.append(p)
        elif (base / f"{p}.py").is_file():
            keep.append(p)
            break
        else:
            break
    return ".".join(keep) if keep else None


_trees: dict[str, tuple] = {}


def parsed(path: Path):
    key = str(path)
    if key not in _trees:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        _trees[key] = (tree, module_imports(tree), module_aliases(tree))
    return _trees[key]


def services_used(fn) -> list[str]:
    try:
        path = Path(inspect.getsourcefile(fn))
        line = inspect.getsourcelines(fn)[1]
    except (TypeError, OSError):
        return []
    tree, imports, aliases = parsed(path)
    candidates = [n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name == fn.__name__]
    if not candidates:
        return []
    node = min(candidates, key=lambda n: abs(n.lineno - line))
    names = {n.id for n in ast.walk(node) if isinstance(n, ast.Name)}
    for n in list(names):
        names |= aliases.get(n, set())
    found = set()
    for n in names:
        full = imports.get(n)
        if full:
            s = service_of(full)
            if s:
                found.add(s)
    return sorted(found)


_defs: dict[str, dict[str, list[tuple[str, int]]]] = {}


def service_defs(service: str) -> dict[str, list[tuple[str, int]]]:
    if service not in _defs:
        base = BACKEND / "app" / "services" / Path(*service.split("."))
        files = sorted(base.rglob("*.py")) if base.is_dir() else [base.with_suffix(".py")]
        found: dict[str, list[tuple[str, int]]] = {}
        for f in files:
            if not f.exists():
                continue
            tree = parsed(f)[0]
            for n in ast.walk(tree):
                if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and not n.name.startswith("_"):
                    found.setdefault(n.name, []).append((rel(str(f)), n.lineno))
        _defs[service] = found
    return _defs[service]


def service_calls(fn, services: list[str]) -> list[dict]:
    try:
        path = Path(inspect.getsourcefile(fn))
        line = inspect.getsourcelines(fn)[1]
    except (TypeError, OSError):
        return []
    tree = parsed(path)[0]
    candidates = [n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name == fn.__name__]
    if not candidates:
        return []
    node = min(candidates, key=lambda n: abs(n.lineno - line))
    called = []
    for n in ast.walk(node):
        if isinstance(n, ast.Call):
            if isinstance(n.func, ast.Attribute):
                called.append(n.func.attr)
            elif isinstance(n.func, ast.Name):
                called.append(n.func.id)
    out, seen = [], set()
    for name in called:
        for service in services:
            for file, ln in service_defs(service).get(name, [])[:1]:
                if (file, ln) not in seen:
                    seen.add((file, ln))
                    out.append({"service": service, "name": name, "file": file, "line": ln})
    return out


def routes() -> tuple[list[dict], list[dict]]:
    from app.main import app
    from fastapi.routing import APIRoute

    found = []

    def walk(rs):
        for r in rs:
            if hasattr(r, "original_router"):
                walk(r.original_router.routes)
            elif isinstance(r, APIRoute):
                found.append(r)

    walk(app.routes)
    spec = app.openapi()
    by_key = {}
    for r in found:
        for m in r.methods:
            by_key.setdefault((m, r.path), r)
    out = []
    matched = set()
    for path, ops in sorted(spec["paths"].items()):
        for method, op in ops.items():
            m = method.upper()
            key = (m, path)
            if key not in by_key:
                key = next((k for k in by_key if k[0] == m and path.endswith(k[1]) and k not in matched), key)
            r = by_key.get(key)
            matched.add(key)
            desc = (op.get("description") or "").strip()
            who = re.split(r"(?<=\.)\s", desc, maxsplit=1)[0] if desc else ""
            errors_part = desc.split("Errors:", 1)[1] if "Errors:" in desc else ""
            file, line = source_of(r.endpoint) if r else (None, None)
            out.append(
                {
                    "method": m,
                    "path": path,
                    "operation_id": op.get("operationId"),
                    "summary": op.get("summary"),
                    "tags": op.get("tags", []),
                    "who": who,
                    "errors": sorted({f"{a} {b}" for a, b in ERRORS.findall(errors_part)}),
                    "module": r.endpoint.__module__ if r else None,
                    "function": r.endpoint.__name__ if r else None,
                    "file": file,
                    "line": line,
                    "services": (used := services_used(r.endpoint) if r else []),
                    "calls": service_calls(r.endpoint, used) if r else [],
                }
            )
    unmatched = [{"method": m, "path": p} for (m, p) in by_key if (m, p) not in matched]
    return out, unmatched


def settings_rows() -> list[dict]:
    from app.services import settings as s

    return [{"key": k, "type": type(v).__name__, "default": v} for k, v in sorted(s.DEFAULTS.items())]


def jobs() -> dict:
    from app.services.outbox import HANDLERS
    from app.workers.main import WorkerSettings

    funcs = []
    for f in WorkerSettings.functions:
        fn = getattr(f, "coroutine", f)
        file, line = source_of(fn)
        funcs.append({"name": fn.__name__, "module": fn.__module__, "file": file, "line": line})
    crons = []
    for c in WorkerSettings.cron_jobs:
        fn = c.coroutine
        file, line = source_of(fn)
        crons.append({"name": fn.__name__, "module": fn.__module__, "file": file, "line": line})
    events = [{"event": k, "job": v[0]} for k, v in sorted(HANDLERS.items())]
    return {"functions": funcs, "crons": crons, "outbox": events}


def personas() -> list[dict]:
    from app.demo.personas import PERSONAS, nickname

    return [
        {
            "key": p.key,
            "label": p.label,
            "kind": p.kind,
            "role": p.role or None,
            "nickname": nickname(p.key) if p.role else None,
        }
        for p in PERSONAS
    ]


def main() -> None:
    logging.disable(logging.CRITICAL)
    result = {"tables": tables()}
    result["routes"], result["routes_not_in_openapi"] = routes()
    result["settings"] = settings_rows()
    result["jobs"] = jobs()
    result["personas"] = personas()
    sys.stdout.write(json.dumps(result, default=str))


if __name__ == "__main__":
    main()
