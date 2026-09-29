"""Print the Mermaid ER diagrams of docs/report/database.md from the SQLAlchemy models.

Read-only: imports the models, never connects to the database or starts services.

    cd backend
    TRUSTLINK_AUTOSTART=0 uv run python ../docs/report/scripts/er_diagrams.py > er.md

Paste the output into database.md after a schema change (tables are grouped by DOMAINS).
"""

import os
import sys
from pathlib import Path

os.environ.setdefault("TRUSTLINK_AUTOSTART", "0")
sys.path.insert(0, str(Path.cwd()))

from sqlalchemy.dialects import postgresql  # noqa: E402

import app.models  # noqa: E402,F401
from app.db import Base  # noqa: E402

DOMAINS: dict[str, list[str]] = {
    "Identity graph and store ownership": [
        "identifier_types", "platforms", "edge_reasons", "identifiers", "clusters",
        "identifier_links", "identifier_edges", "cluster_actions", "identifier_periods",
        "profiles", "profile_handle_history", "ownership_challenges", "ownership_periods",
    ],
    "Users and auth": [
        "roles", "users", "otp_challenges", "devices", "sessions", "user_sanctions",
        "notifications",
    ],
    "Claims and evidence": [
        "evidence_kinds", "claim_types", "claim_outcomes", "claims", "claim_entries",
        "evidence", "claim_resolutions", "redactions",
    ],
    "Moderation, credibility and scores": [
        "reporter_credibility", "credibility_events", "appeals", "trust_scores",
        "trust_score_history", "audit_log",
    ],
    "Commerce and delivery": [
        "payment_methods", "orders", "order_events", "store_ratings", "trust_cards",
        "carriers", "carrier_representatives",
    ],
    "Images and snapshots": ["images", "snapshots"],
    "Communities": [
        "post_kinds", "reaction_kinds", "content_report_reasons", "communities",
        "community_follows", "store_follows", "posts", "comments", "media", "reactions",
        "post_views", "content_reports",
    ],
    "AI": [
        "ai_cache", "ai_models", "ai_predictions", "ai_feedback", "assistant_messages",
        "watcher_alerts", "derja_terms",
    ],
    "System": ["settings", "outbox", "lookups"],
}

PG = postgresql.dialect()


def short_type(col) -> str:
    try:
        t = col.type.compile(dialect=PG).lower()
    except Exception:
        t = type(col.type).__name__.lower()
    t = t.replace("timestamp with time zone", "timestamptz").replace("double precision", "float")
    if t.startswith("varchar") or t.startswith("character varying"):
        return "varchar"
    if t.startswith("numeric"):
        return "numeric"
    if t.startswith("vector"):
        return "vector512"
    if t.endswith("[]"):
        return t[:-2].split("(")[0].replace(" ", "_") + "_array"
    return t.split("(")[0].replace(" ", "_")


def keys(col, unique_cols: set[str]) -> str:
    k = []
    if col.primary_key:
        k.append("PK")
    if col.foreign_keys:
        k.append("FK")
    if (col.unique or col.name in unique_cols) and not col.primary_key:
        k.append("UK")
    return ", ".join(k)


def main() -> None:
    tables = Base.metadata.tables
    placed = {t for ts in DOMAINS.values() for t in ts}
    missing = sorted(set(tables) - placed)
    if missing:
        DOMAINS["Other (not placed yet)"] = missing
    for domain, names in DOMAINS.items():
        names = [n for n in names if n in tables]
        print(f"### {domain}\n")
        print("```mermaid\nerDiagram")
        rels, outside = [], set()
        for name in names:
            t = tables[name]
            unique_cols = {
                c.name
                for con in t.constraints
                if con.__class__.__name__ == "UniqueConstraint" and len(con.columns) == 1
                for c in con.columns
            }
            cols = sorted(t.columns, key=lambda c: (not c.primary_key, False))
            print(f"    {name} {{")
            for c in cols:
                k = keys(c, unique_cols)
                print(f"        {short_type(c)} {c.name}{(' ' + k) if k else ''}")
            print("    }")
            for c in t.columns:
                for fk in c.foreign_keys:
                    parent = fk.column.table.name
                    left = "|o" if c.nullable else "||"
                    right = "o|" if (c.unique or c.name in unique_cols) else "o{"
                    rels.append(f'    {parent} {left}--{right} {name} : "{c.name}"')
                    if parent not in names:
                        outside.add(parent)
        for r in rels:
            print(r)
        print("```\n")
        if outside:
            print("Tables from other domains (shown as empty boxes): "
                  + ", ".join(f"`{o}`" for o in sorted(outside)) + ".\n")


if __name__ == "__main__":
    main()
