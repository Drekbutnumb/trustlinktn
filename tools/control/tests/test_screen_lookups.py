import ast
import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-lookups-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import safety, system
from panel.screens import lookups

COLUMNS = [
    {"name": "code", "type": "character varying", "nullable": False, "has_default": False, "max_length": 32},
    {"name": "name_fr", "type": "character varying", "nullable": True, "has_default": False, "max_length": 80},
    {"name": "sort", "type": "smallint", "nullable": False, "has_default": True, "max_length": None},
    {"name": "active", "type": "boolean", "nullable": False, "has_default": True, "max_length": None},
]
ROWS = [
    {"code": "scam", "name_fr": "Arnaque", "sort": 1, "active": True},
    {"code": "other", "name_fr": None, "sort": 2, "active": False},
]


class FakePsql:
    def __init__(self):
        self.refs = []
        self.used = 0
        self.down = False

    def __call__(self, sql, timeout=15):
        if self.down:
            return system.Result(1, "", "boom", 0)
        if "PRIMARY KEY" in sql:
            out = ["claim_types"]
        elif "information_schema.columns" in sql:
            out = COLUMNS
        elif "pg_constraint" in sql:
            out = self.refs
        elif "FROM orders WHERE" in sql:
            out = {"n": self.used}
        elif "count(*)" in sql:
            out = {"n": len(ROWS)}
        else:
            out = ROWS
        return system.Result(0, json.dumps(out), "", 0)


def make_versions():
    d = Path(tempfile.mkdtemp(prefix="versions-"))
    (d / "0001_first.py").write_text('revision: str = "0001"\ndown_revision: str | None = None\n')
    (d / "0002_second.py").write_text('revision: str = "0002"\ndown_revision: str | None = "0001"\n')
    return d


def literals(text, name):
    for node in ast.parse(text).body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == name:
            return ast.literal_eval(node.value)
    return None


class LookupsTests(unittest.TestCase):
    def setUp(self):
        self.fake = FakePsql()
        self.orig = system.psql
        system.psql = self.fake
        self.vdir = make_versions()
        safety.set_freeze(False)

    def tearDown(self):
        system.psql = self.orig
        safety.set_freeze(False)

    def body(self, **extra):
        base = {
            "table": "claim_types",
            "add": [{"code": "late_delivery", "name_fr": "Retard", "sort": "5", "active": ""}],
            "remove": ["other"],
        }
        base.update(extra)
        return base

    def test_overview_and_rows(self):
        data = lookups.get(None, "/api/lookups", {})
        self.assertEqual(data["tables"][0]["table"], "claim_types")
        self.assertEqual(data["tables"][0]["count"], 2)
        rows = lookups.get(None, "/api/lookups/rows", {"table": ["claim_types"]})
        self.assertEqual(len(rows["rows"]), 2)
        self.assertEqual(lookups.get(None, "/api/lookups/rows", {"table": ["users"]})["error"], "unknown_table")

    def test_preview_numbering_and_text(self):
        res = lookups.preview(self.body(), self.vdir)
        self.assertTrue(res["ok"])
        self.assertEqual(res["file_name"], "0003_lookup_claim_types.py")
        text = res["text"]
        compile(text, res["file_name"], "exec")
        self.assertIn('revision: str = "0003"', text)
        self.assertIn('down_revision: str | Sequence[str] | None = "0002"', text)
        self.assertFalse([ln for ln in text.splitlines() if ln.strip().startswith("#")])

    def test_downgrade_reverses_upgrade(self):
        text = lookups.preview(self.body(), self.vdir)["text"]
        up = text.split("def upgrade")[1].split("def downgrade")[0]
        down = text.split("def downgrade")[1]
        self.assertIn("op.bulk_insert(TABLE, ADDED)", up)
        self.assertIn("DELETE FROM claim_types WHERE code IN ('other')", up)
        self.assertIn("DELETE FROM claim_types WHERE code IN ('late_delivery')", down)
        self.assertIn("op.bulk_insert(TABLE, REMOVED)", down)
        added = literals(text, "ADDED")
        removed = literals(text, "REMOVED")
        self.assertEqual(added, [{"code": "late_delivery", "name_fr": "Retard", "sort": 5}])
        self.assertEqual(removed, [ROWS[1]])

    def test_refusals(self):
        for body, error in [
            (self.body(table="users"), "unknown_table"),
            (self.body(table="claim_types; drop"), "unknown_table"),
            (self.body(add=[{"code": "Bad Code"}]), "bad_code"),
            (self.body(add=[{"code": "x" * 33}]), "bad_code"),
            (self.body(add=[{"code": "a"}, {"code": "a"}]), "duplicate_code"),
            (self.body(add=[{"code": "scam"}], remove=[]), "exists"),
            (self.body(add=[], remove=["nope"]), "unknown_code"),
            (self.body(add=[], remove=["BAD"]), "bad_code"),
            (self.body(add=[{"code": "a", "sort": "x"}]), "bad_value"),
            (self.body(add=[{"code": "a", "bogus": "1"}]), "unknown_column"),
            (self.body(add=[], remove=[]), "nothing"),
        ]:
            self.assertEqual(lookups.preview(body, self.vdir)["error"], error, body)

    def test_warning_for_references(self):
        self.fake.refs = [{"table": "orders", "column": "kind"}]
        self.fake.used = 3
        res = lookups.preview(self.body(add=[]), self.vdir)
        self.assertTrue(res["ok"])
        self.assertEqual(len(res["warnings"]), 1)
        self.assertIn("orders.kind: 3", res["warnings"][0]["en"])

    def test_write(self):
        res = lookups.write(self.body(confirm="MIGRATION"), self.vdir)
        self.assertTrue(res["ok"], res)
        target = self.vdir / "0003_lookup_claim_types.py"
        self.assertEqual(res["path"], str(target))
        self.assertTrue(target.exists())
        compile(target.read_text(), target.name, "exec")
        self.assertIn("Base de données", res["next"])

    def test_write_refusals(self):
        self.assertEqual(lookups.write(self.body(), self.vdir)["error"], "confirm")
        self.assertEqual(lookups.write(self.body(confirm="migration"), self.vdir)["error"], "confirm")
        self.assertEqual(list(self.vdir.glob("0003*")), [])
        safety.set_freeze(True)
        self.assertEqual(lookups.write(self.body(confirm="MIGRATION"), self.vdir)["error"], "frozen")
        self.assertEqual(list(self.vdir.glob("0003*")), [])
        safety.set_freeze(False)
        (self.vdir / "0003_other.py").write_text('revision: str = "0003"\ndown_revision: str | None = "0002"\n')
        res = lookups.write(self.body(confirm="MIGRATION", file_name="0003_lookup_claim_types.py"), self.vdir)
        self.assertEqual(res["error"], "head_changed")
        self.assertFalse((self.vdir / "0003_lookup_claim_types.py").exists())

    def test_file_exists(self):
        (self.vdir / "0003_lookup_claim_types.py").write_text("x = 1\n")
        res = lookups.write(self.body(confirm="MIGRATION"), self.vdir)
        self.assertEqual(res["error"], "file_exists")
        self.assertEqual(re.sub(r"\s", "", (self.vdir / "0003_lookup_claim_types.py").read_text()), "x=1")

    def test_db_down(self):
        self.fake.down = True
        self.assertEqual(lookups.get(None, "/api/lookups", {})["error"], "db_down")


if __name__ == "__main__":
    unittest.main()
