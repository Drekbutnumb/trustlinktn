import json
import re
from pathlib import Path

from panel import journal, safety, system
from panel.config import ROOT

PREFIX = "lookups"
TAB = {"label": {"fr": "Listes", "en": "Lists"}, "order": 77}

CODE_RE = re.compile(r"^[a-z0-9_]{1,32}$")
TABLE_RE = re.compile(r"^[a-z][a-z0-9_]{0,62}$")
ROW_LIMIT = 500
WORD = "MIGRATION"
NEXT_STEP = "Appliquez-la : Base de données › Mettre à jour (upgrade head), puis testez la descente si besoin."
INT_TYPES = ("smallint", "integer", "bigint")
FLOAT_TYPES = ("numeric", "real", "double precision")
SA_TYPES = {
    "smallint": "sa.SmallInteger",
    "integer": "sa.Integer",
    "bigint": "sa.BigInteger",
    "boolean": "sa.Boolean",
    "numeric": "sa.Numeric",
    "real": "sa.Float",
    "double precision": "sa.Float",
    "jsonb": "sa.JSON",
    "json": "sa.JSON",
}
REV_RE = re.compile(r"^revision\s*(?::\s*str)?\s*=\s*['\"]([^'\"]+)", re.MULTILINE)
DOWN_RE = re.compile(r"^down_revision[^=]*=\s*(.+)$", re.MULTILINE)


class Refused(Exception):
    def __init__(self, code: str, fr: str, en: str):
        super().__init__(code)
        self.payload = {"ok": False, "error": code, "message": {"fr": fr, "en": en}}


def versions_dir() -> Path:
    return ROOT / "backend" / "alembic" / "versions"


def ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def query_json(sql: str):
    r = system.psql(sql)
    if not r.ok:
        raise Refused("db_down", "La base de données ne répond pas.", "The database does not answer.")
    text = r.out.strip()
    if not text:
        return []
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        raise Refused("db_bad_answer", "Réponse inattendue de la base.", "Unexpected answer from the database.") from None


def table_names() -> list[str]:
    sql = (
        "SELECT coalesce(json_agg(s.table_name ORDER BY s.table_name), '[]'::json) FROM ("
        "SELECT tc.table_name FROM information_schema.table_constraints tc "
        "JOIN information_schema.key_column_usage k ON k.constraint_name = tc.constraint_name "
        "AND k.table_schema = tc.table_schema AND k.table_name = tc.table_name "
        "JOIN information_schema.columns c ON c.table_schema = tc.table_schema "
        "AND c.table_name = tc.table_name AND c.column_name = 'code' "
        "WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public' "
        "AND c.data_type IN ('text', 'character varying') "
        "GROUP BY tc.table_name HAVING count(*) = 1 AND max(k.column_name) = 'code') s"
    )
    return [n for n in query_json(sql) if isinstance(n, str) and TABLE_RE.match(n)]


def columns_of(table: str) -> list[dict]:
    sql = (
        "SELECT coalesce(json_agg(json_build_object('name', column_name, 'type', data_type, "
        "'nullable', is_nullable = 'YES', 'has_default', column_default IS NOT NULL, "
        "'max_length', character_maximum_length) ORDER BY ordinal_position), '[]'::json) "
        f"FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '{table}'"
    )
    return query_json(sql)


def count_of(table: str) -> int:
    rows = query_json(f"SELECT json_build_object('n', count(*)) FROM {ident(table)}")
    return int(rows.get("n", 0)) if isinstance(rows, dict) else 0


def known_table(table) -> str:
    if not isinstance(table, str) or not TABLE_RE.match(table) or table not in table_names():
        raise Refused("unknown_table", "Cette liste n'existe pas.", "This list does not exist.")
    return table


def overview() -> dict:
    out = []
    for name in table_names():
        out.append({"table": name, "columns": columns_of(name), "count": count_of(name)})
    return {"tables": out}


def rows_of(table: str) -> list[dict]:
    return query_json(f"SELECT coalesce(json_agg(t), '[]'::json) FROM (SELECT * FROM {ident(table)} ORDER BY code LIMIT {ROW_LIMIT}) t")


def read_graph(vdir: Path) -> tuple[list[str], int]:
    revs, downs, top = set(), set(), 0
    for f in vdir.glob("*.py"):
        text = f.read_text(encoding="utf-8", errors="ignore")
        m = REV_RE.search(text)
        if not m:
            continue
        revs.add(m.group(1))
        if m.group(1).isdigit():
            top = max(top, int(m.group(1)))
        d = DOWN_RE.search(text)
        if d:
            downs.update(re.findall(r"['\"]([^'\"]+)['\"]", d.group(1)))
    return sorted(revs - downs), top


def coerce(column: dict, value):
    kind = column["type"]
    name = column["name"]
    try:
        if kind == "boolean":
            if isinstance(value, bool):
                return value
            if str(value).strip().lower() in ("true", "1", "yes", "oui"):
                return True
            if str(value).strip().lower() in ("false", "0", "no", "non"):
                return False
            raise ValueError
        if kind in INT_TYPES:
            if isinstance(value, bool):
                raise ValueError
            return int(str(value).strip())
        if kind in FLOAT_TYPES:
            return float(str(value).strip())
        if kind in ("jsonb", "json"):
            return json.loads(value) if isinstance(value, str) else value
    except ValueError:
        raise Refused("bad_value", f"Valeur incorrecte pour « {name} ».", f"Wrong value for '{name}'.") from None
    text = str(value)
    limit = column.get("max_length")
    if limit and len(text) > limit:
        raise Refused("too_long", f"« {name} » dépasse {limit} caractères.", f"'{name}' is longer than {limit} characters.")
    return text


def empty(value) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def clean_added(columns: list[dict], add) -> tuple[list[str], list[dict]]:
    by_name = {c["name"]: c for c in columns}
    if not isinstance(add, list):
        raise Refused("bad_body", "Format incorrect.", "Wrong format.")
    rows = []
    for raw in add:
        if not isinstance(raw, dict):
            raise Refused("bad_body", "Format incorrect.", "Wrong format.")
        for key in raw:
            if key not in by_name:
                raise Refused("unknown_column", f"Colonne inconnue : {key}.", f"Unknown column: {key}.")
        row = {k: v for k, v in raw.items() if not empty(v)}
        code = row.get("code")
        if not isinstance(code, str) or not CODE_RE.match(code):
            raise Refused(
                "bad_code",
                "Le code doit avoir 1 à 32 signes : minuscules, chiffres ou _.",
                "The code must be 1 to 32 characters: lowercase letters, digits or _.",
            )
        for c in columns:
            if not c["nullable"] and not c["has_default"] and c["name"] not in row:
                raise Refused(
                    "missing_column",
                    f"Le champ « {c['name']} » est obligatoire.",
                    f"The field '{c['name']}' is required.",
                )
        rows.append({k: coerce(by_name[k], v) for k, v in row.items()})
    codes = [r["code"] for r in rows]
    if len(set(codes)) != len(codes):
        raise Refused("duplicate_code", "Un code est répété.", "A code is repeated.")
    used = [c["name"] for c in columns if any(c["name"] in r for r in rows)]
    for c in columns:
        if c["name"] in used and not c["nullable"] and any(c["name"] not in r for r in rows):
            raise Refused(
                "missing_column",
                f"Le champ « {c['name']} » doit être rempli sur chaque ligne.",
                f"The field '{c['name']}' must be filled on every row.",
            )
    full = []
    for r in rows:
        full.append({n: r.get(n) for n in used})
    return used, full


def clean_removed(remove, current_codes: set[str]) -> list[str]:
    if not isinstance(remove, list):
        raise Refused("bad_body", "Format incorrect.", "Wrong format.")
    seen = []
    for code in remove:
        if not isinstance(code, str) or not CODE_RE.match(code):
            raise Refused("bad_code", "Code à retirer incorrect.", "Wrong code to remove.")
        if code not in current_codes:
            raise Refused("unknown_code", f"Le code « {code} » n'existe pas.", f"The code '{code}' does not exist.")
        if code not in seen:
            seen.append(code)
    return seen


def references(table: str, codes: list[str]) -> list[str]:
    if not codes:
        return []
    fks = query_json(
        "SELECT coalesce(json_agg(json_build_object('table', c.conrelid::regclass::text, 'column', a.attname)), '[]'::json) "
        "FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] "
        f"WHERE c.contype = 'f' AND c.confrelid = '{ident(table)}'::regclass AND array_length(c.conkey, 1) = 1"
    )
    listed = ", ".join("'" + c + "'" for c in codes)
    found = []
    for fk in fks:
        ref, col = str(fk.get("table", "")), str(fk.get("column", ""))
        if not ref or not col:
            continue
        got = query_json(f"SELECT json_build_object('n', count(*)) FROM {ref} WHERE {ident(col)} IN ({listed})")
        n = int(got.get("n", 0)) if isinstance(got, dict) else 0
        if n:
            found.append(f"{ref}.{col}: {n}")
    return found


def row_lines(rows: list[dict]) -> str:
    if not rows:
        return "[]"
    lines = ["["]
    for r in rows:
        lines.append("    {" + ", ".join(f"{k!r}: {v!r}" for k, v in r.items()) + "},")
    lines.append("]")
    return "\n".join(lines)


def sa_type(column: dict) -> str:
    return SA_TYPES.get(column["type"], "sa.String")


def slug_of(table: str) -> str:
    return re.sub(r"[^a-z0-9_]+", "_", f"lookup_{table}")[:40].strip("_")


def build(table: str, columns: list[dict], used: list[str], added: list[dict], removed_rows: list[dict], revision: str, down: str) -> str:
    names = [c["name"] for c in columns]
    cols = ",\n    ".join(f"sa.column({c['name']!r}, {sa_type(c)})" for c in columns)
    added_codes = [r["code"] for r in added]
    removed_codes = [r["code"] for r in removed_rows]
    out = [
        "from collections.abc import Sequence",
        "",
        "import sqlalchemy as sa",
        "",
        "from alembic import op",
        "",
        f'revision: str = "{revision}"',
        f'down_revision: str | Sequence[str] | None = "{down}"',
        "branch_labels: str | Sequence[str] | None = None",
        "depends_on: str | Sequence[str] | None = None",
        "",
        f"TABLE = sa.table(\n    {table!r},\n    {cols},\n)",
        f"ADDED = {row_lines(added)}",
        f"REMOVED = {row_lines([{n: r.get(n) for n in names} for r in removed_rows])}",
        "",
        "",
        "def upgrade() -> None:",
    ]
    body = []
    if added:
        body.append("    op.bulk_insert(TABLE, ADDED)")
    if removed_codes:
        body.append(f'    op.execute("DELETE FROM {table} WHERE code IN ({", ".join(repr(c) for c in removed_codes)})")')
    out += body or ["    pass"]
    out += ["", "", "def downgrade() -> None:"]
    body = []
    if added_codes:
        body.append(f'    op.execute("DELETE FROM {table} WHERE code IN ({", ".join(repr(c) for c in added_codes)})")')
    if removed_codes:
        body.append("    op.bulk_insert(TABLE, REMOVED)")
    out += body or ["    pass"]
    return "\n".join(out) + "\n"


def project_format(text: str, name: str) -> str:
    ruff = ROOT / "backend" / ".venv" / "bin" / "ruff"
    if not ruff.exists():
        return text
    r = system.run([str(ruff), "format", "--stdin-filename", name, "-"], cwd=ROOT / "backend", stdin=text, timeout=30)
    return r.out if r.ok and r.out.strip() else text


def plan(body: dict, vdir: Path) -> dict:
    table = known_table(body.get("table"))
    columns = columns_of(table)
    add = body.get("add") or []
    remove = body.get("remove") or []
    if not add and not remove:
        raise Refused(
            "nothing", "Rien à écrire : ajoutez ou retirez au moins une ligne.", "Nothing to write: add or remove at least one row."
        )
    current = rows_of(table)
    current_codes = {r["code"] for r in current}
    used, added = clean_added(columns, add)
    removed = clean_removed(remove, current_codes)
    for r in added:
        if r["code"] in current_codes and r["code"] not in removed:
            raise Refused("exists", f"Le code « {r['code']} » existe déjà.", f"The code '{r['code']}' already exists.")
    heads, top = read_graph(vdir)
    if len(heads) != 1:
        raise Refused(
            "heads", "Les migrations ont plusieurs têtes : corrigez d'abord.", "The migrations have several heads: fix that first."
        )
    head = heads[0]
    revision = f"{top + 1:04d}"
    removed_rows = [r for r in current if r["code"] in removed]
    text = build(table, columns, used, added, removed_rows, revision, head)
    warnings = []
    refs = references(table, removed)
    if refs:
        warnings.append(
            {
                "fr": "Des lignes utilisent encore ces codes (" + "; ".join(refs) + ") : la migration échouera tant qu'elles existent.",
                "en": "Rows still use these codes (" + "; ".join(refs) + "): the migration will fail while they exist.",
            }
        )
    name = f"{revision}_{slug_of(table)}.py"
    return {"ok": True, "file_name": name, "text": project_format(text, name), "warnings": warnings, "head": head}


def preview(body: dict, vdir: Path | None = None) -> dict:
    try:
        return plan(body, vdir or versions_dir())
    except Refused as e:
        return e.payload


def write(body: dict, vdir: Path | None = None) -> dict:
    res = safety.refuse_if_frozen("write migration")
    if res is not None:
        return res
    if body.get("confirm") != WORD:
        return {"ok": False, "error": "confirm", "message": {"fr": f"Tapez {WORD} pour confirmer.", "en": f"Type {WORD} to confirm."}}
    vdir = vdir or versions_dir()
    try:
        built = plan(body, vdir)
    except Refused as e:
        return e.payload
    asked = body.get("file_name")
    if asked and asked != built["file_name"]:
        return {
            "ok": False,
            "error": "head_changed",
            "message": {
                "fr": "Les migrations ont changé depuis l'aperçu : refaites l'aperçu.",
                "en": "The migrations changed since the preview: preview again.",
            },
        }
    target = vdir / built["file_name"]
    if target.exists() or any(vdir.glob(built["file_name"][:4] + "_*.py")):
        return {"ok": False, "error": "file_exists", "message": {"fr": "Ce fichier existe déjà.", "en": "This file already exists."}}
    target.write_text(built["text"], encoding="utf-8")
    journal.write("write lookup migration", built["file_name"], f"table {body.get('table')}")
    return {"ok": True, "path": str(target), "next": NEXT_STEP}


def get(monitor, path: str, q: dict):
    try:
        if path == "/api/lookups":
            return overview()
        if path == "/api/lookups/rows":
            table = known_table(q.get("table", [""])[0])
            return {"table": table, "rows": rows_of(table), "limit": ROW_LIMIT}
    except Refused as e:
        return e.payload
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/lookups/preview":
        return preview(body)
    if path == "/api/lookups/write":
        return write(body)
    return None
