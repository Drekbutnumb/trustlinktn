"""Staff tools: identity links and leaked buyer reports (2026-10-16).

Linked identities (services/identity/staff.py, services/identity/evidence_links.py):
- `edge_reasons`: `found_in_evidence` (a number, a handle or a store link read in a claimant's
  evidence: a suggestion only, never merges clusters, a moderator decides), worded in fr / ar / en.
- `identifier_edges`: who promoted a suggestion and why (`confirmed_at`, `confirmed_by`,
  `confirm_reason`) and what a removed edge was before (`removed_from`: active = a link a
  moderator took away, suggested = a suggestion refused). Removed edges stay (history).
- `cluster_actions.action`: besides merge / split, each staff decision is its own row (link,
  unlink, confirm, reject), so none is silent even when no cluster changed.

Leaked buyer reports (services/buyer_reports/):
- `user_sanctions.kind`: `buyer_checks_revoked` (a store loses the buyer reports; its other
  lookups stay), imposed and lifted through the sanctions service (the store is told, can appeal).
- `buyer_check_flags`: the staff queue the nightly scan fills (buyer checks of the last days far
  above the store's orders; ratio, minimum and window are settings). One open flag per account.

Downgrade: drops the table, the columns and the edge reason; rows written with the new kinds
(sanctions, cluster actions, found-in-evidence edges) are deleted first so the older checks hold.

Revision ID: 0053
Revises: 0052
Create Date: 2026-10-16 18:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0053"
down_revision: str | Sequence[str] | None = "0052"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_ACTIONS = "action IN ('merge', 'split')"
NEW_ACTIONS = "action IN ('merge', 'split', 'link', 'unlink', 'confirm', 'reject')"
OLD_KINDS = "kind IN ('filing_suspended', 'lookups_suspended', 'account_suspended')"
NEW_KINDS = (
    "kind IN ('filing_suspended', 'lookups_suspended', 'account_suspended', 'buyer_checks_revoked')"
)

FOUND_IN_EVIDENCE = {
    "code": "found_in_evidence",
    "description": "Read in a claimant's evidence (number, handle or store link)",
    "auto_cluster": False,
    "default_weight": 0.5,
    "name_fr": "Lu dans une preuve",
    "name_ar": "مقروء في دليل",
    "name_en": "Read in evidence",
    "description_fr": "Un numéro, un identifiant ou un lien de boutique lu dans une preuve "
    "envoyée par le plaignant",
    "description_ar": "رقم أو اسم مستخدم أو رابط متجر قُرئ في دليل أرسله صاحب الشكوى",
}


def upgrade() -> None:
    """Upgrade schema."""
    # ---- identity links ----
    edge_reasons = sa.table(
        "edge_reasons",
        *(
            sa.column(c)
            for c in (
                "code",
                "description",
                "auto_cluster",
                "default_weight",
                "name_fr",
                "name_ar",
                "name_en",
                "description_fr",
                "description_ar",
            )
        ),
    )
    op.bulk_insert(edge_reasons, [FOUND_IN_EVIDENCE])

    op.add_column(
        "identifier_edges", sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("identifier_edges", sa.Column("confirmed_by", sa.Uuid(), nullable=True))
    op.add_column("identifier_edges", sa.Column("confirm_reason", sa.Text(), nullable=True))
    op.add_column(
        "identifier_edges", sa.Column("removed_from", sa.String(length=16), nullable=True)
    )
    op.create_foreign_key(
        op.f("fk_identifier_edges_confirmed_by_users"),
        "identifier_edges",
        "users",
        ["confirmed_by"],
        ["id"],
    )
    # the suggestions queue: suggested edges, newest first
    op.create_index(
        "ix_identifier_edges_suggested",
        "identifier_edges",
        ["created_at"],
        unique=False,
        postgresql_where=sa.text("status = 'suggested'"),
    )
    op.drop_constraint(op.f("ck_cluster_actions_action"), "cluster_actions", type_="check")
    op.create_check_constraint(op.f("ck_cluster_actions_action"), "cluster_actions", NEW_ACTIONS)
    op.create_index(
        "ix_cluster_actions_cluster", "cluster_actions", ["cluster_id", "created_at"], unique=False
    )

    # ---- leaked buyer reports ----
    op.drop_constraint(op.f("ck_user_sanctions_kind"), "user_sanctions", type_="check")
    op.create_check_constraint(op.f("ck_user_sanctions_kind"), "user_sanctions", NEW_KINDS)

    op.create_table(
        "buyer_check_flags",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("store_profile_id", sa.Uuid(), nullable=True),
        sa.Column("window_days", sa.SmallInteger(), nullable=False),
        sa.Column("checks", sa.Integer(), nullable=False),
        sa.Column("numbers", sa.Integer(), nullable=False),
        sa.Column("orders", sa.Integer(), nullable=False),
        sa.Column("last_scan_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="open", nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by", sa.Uuid(), nullable=True),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("sanction_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('open', 'cleared', 'revoked')", name=op.f("ck_buyer_check_flags_status")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_buyer_check_flags_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["store_profile_id"],
            ["profiles.id"],
            name=op.f("fk_buyer_check_flags_store_profile_id_profiles"),
        ),
        sa.ForeignKeyConstraint(
            ["decided_by"], ["users.id"], name=op.f("fk_buyer_check_flags_decided_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["sanction_id"],
            ["user_sanctions.id"],
            name=op.f("fk_buyer_check_flags_sanction_id_user_sanctions"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_buyer_check_flags")),
    )
    op.create_index(
        "uq_buyer_check_flags_open",
        "buyer_check_flags",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
    )
    op.create_index(
        "ix_buyer_check_flags_status",
        "buyer_check_flags",
        ["status", "created_at"],
        unique=False,
    )
    # the trace box: a watermark code -> its lookup
    op.create_index(
        "ix_lookups_watermark",
        "lookups",
        ["watermark_code"],
        unique=False,
        postgresql_where=sa.text("watermark_code IS NOT NULL"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_lookups_watermark", table_name="lookups")
    op.drop_index("ix_buyer_check_flags_status", table_name="buyer_check_flags")
    op.drop_index("uq_buyer_check_flags_open", table_name="buyer_check_flags")
    op.drop_table("buyer_check_flags")

    op.execute(
        "DELETE FROM appeals WHERE target_type = 'sanction' AND target_id IN "
        "(SELECT id FROM user_sanctions WHERE kind = 'buyer_checks_revoked')"
    )
    op.execute("DELETE FROM user_sanctions WHERE kind = 'buyer_checks_revoked'")
    op.drop_constraint(op.f("ck_user_sanctions_kind"), "user_sanctions", type_="check")
    op.create_check_constraint(op.f("ck_user_sanctions_kind"), "user_sanctions", OLD_KINDS)

    op.drop_index("ix_cluster_actions_cluster", table_name="cluster_actions")
    op.execute("DELETE FROM cluster_actions WHERE NOT (" + OLD_ACTIONS + ")")
    op.drop_constraint(op.f("ck_cluster_actions_action"), "cluster_actions", type_="check")
    op.create_check_constraint(op.f("ck_cluster_actions_action"), "cluster_actions", OLD_ACTIONS)
    op.drop_index("ix_identifier_edges_suggested", table_name="identifier_edges")
    op.drop_constraint(
        op.f("fk_identifier_edges_confirmed_by_users"), "identifier_edges", type_="foreignkey"
    )
    op.drop_column("identifier_edges", "removed_from")
    op.drop_column("identifier_edges", "confirm_reason")
    op.drop_column("identifier_edges", "confirmed_by")
    op.drop_column("identifier_edges", "confirmed_at")
    op.execute("DELETE FROM identifier_edges WHERE reason_code = 'found_in_evidence'")
    op.execute("DELETE FROM edge_reasons WHERE code = 'found_in_evidence'")
