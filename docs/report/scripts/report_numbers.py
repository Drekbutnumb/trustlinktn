"""Print the measurable facts of docs/report/numbers.md. Read-only.

Imports the app (never connects to the database, never starts the WSL services):

    cd backend
    TRUSTLINK_AUTOSTART=0 uv run python ../docs/report/scripts/report_numbers.py

Tests are counted separately (pytest --collect-only, see numbers.md).
"""

import os
import sys
from collections import Counter
from pathlib import Path

os.environ.setdefault("TRUSTLINK_AUTOSTART", "0")
BACKEND = Path.cwd()
sys.path.insert(0, str(BACKEND))

import app.main as main  # noqa: E402
import app.models  # noqa: E402,F401
from app.db import Base  # noqa: E402
from app.services import settings as core_settings  # noqa: E402
from app.services.ai import settings as ai_settings  # noqa: E402
from app.services.community import settings as community_settings  # noqa: E402
from app.services.outbox import HANDLERS  # noqa: E402
from app.workers.main import WorkerSettings  # noqa: E402

METHODS = {"get", "post", "put", "patch", "delete"}


def endpoints() -> None:
    spec = main.app.openapi()
    per_tag: Counter[str] = Counter()
    for ops in spec["paths"].values():
        for method, op in ops.items():
            if method in METHODS:
                per_tag[(op.get("tags") or ["-"])[0]] += 1
    print(f"API paths: {len(spec['paths'])}, operations: {sum(per_tag.values())}")
    for tag, n in sorted(per_tag.items()):
        print(f"  {tag}: {n}")


def schema() -> None:
    tables = Base.metadata.tables.values()
    print(
        f"Tables: {len(tables)}, columns: {sum(len(t.columns) for t in tables)}, "
        f"foreign keys: {sum(len(t.foreign_keys) for t in tables)}, "
        f"indexes: {sum(len(t.indexes) for t in tables)}, "
        f"check constraints: "
        f"{sum(1 for t in tables for c in t.constraints if type(c).__name__ == 'CheckConstraint')}"
    )
    migrations = sorted((BACKEND / "alembic" / "versions").glob("[0-9]*.py"))
    print(f"Migrations: {len(migrations)} ({migrations[0].stem[:4]}..{migrations[-1].stem[:4]})")


def tunables() -> None:
    total = len(core_settings.DEFAULTS)
    ai, com = len(ai_settings.DEFAULTS), len(community_settings.DEFAULTS)
    print(f"Settings: {total} (core {total - ai - com}, AI {ai}, community {com})")
    print(f"Outbox job types: {len(HANDLERS)}")
    print(
        f"Worker functions: {len(WorkerSettings.functions)}, "
        f"cron jobs: {len(WorkerSettings.cron_jobs)}"
    )


def lines_of_code() -> None:
    groups: dict[str, list[int]] = {}
    for p in BACKEND.rglob("*.py"):
        rel = p.relative_to(BACKEND).parts
        if ".venv" in rel or "__pycache__" in rel:
            continue
        if rel[0] == "app" and len(rel) > 2:
            key = f"app/{rel[1]}/" + (f"{rel[2]}/" if rel[1] == "services" and len(rel) > 3 else "")
        elif rel[0] == "app":
            key = "app/ (root files)"
        else:
            key = f"{rel[0]}/"
        lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
        code = sum(1 for line in lines if line.strip() and not line.strip().startswith("#"))
        g = groups.setdefault(key, [0, 0, 0])
        g[0], g[1], g[2] = g[0] + 1, g[1] + len(lines), g[2] + code
    print("Python lines (files / all lines / non-blank non-comment):")
    total = [0, 0, 0]
    for key in sorted(groups):
        f, n, c = groups[key]
        total = [total[0] + f, total[1] + n, total[2] + c]
        print(f"  {key:32} {f:4} {n:7} {c:7}")
    print(f"  {'TOTAL':32} {total[0]:4} {total[1]:7} {total[2]:7}")


if __name__ == "__main__":
    endpoints()
    schema()
    tunables()
    lines_of_code()
