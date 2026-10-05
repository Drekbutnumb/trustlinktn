"""Vérifier (build map section 4): my store checks and the share codes.

- store_checks (VER-3): the last result a reader saw when checking a store (a JSON snapshot of the
  public facts + when), with the one before it kept as `previous_*`; one live row per reader and
  store (partial unique index), "forget" = removed_at.
- store_share_codes (VER-4): the short code of a store's shareable report, one per store.

Downgrade: both tables are dropped (the snapshots are a reader's convenience, they can be rebuilt
by checking again; the codes are re-issued on the next share).

Revision ID: 0028
Revises: 0027
Create Date: 2026-10-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0028"
down_revision: str | Sequence[str] | None = "0027"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "store_checks",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "checked_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("previous_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("previous_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"], ["profiles.id"], name=op.f("fk_store_checks_profile_id_profiles")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_store_checks_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_store_checks")),
    )
    op.create_index(
        op.f("ix_store_checks_profile_id"), "store_checks", ["profile_id"], unique=False
    )
    op.create_index(
        "ix_store_checks_user_checked", "store_checks", ["user_id", "checked_at"], unique=False
    )
    op.create_index(
        "uq_store_checks_live",
        "store_checks",
        ["user_id", "profile_id"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.create_table(
        "store_share_codes",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"], ["profiles.id"], name=op.f("fk_store_share_codes_profile_id_profiles")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_store_share_codes")),
        sa.UniqueConstraint("code", name=op.f("uq_store_share_codes_code")),
        sa.UniqueConstraint("profile_id", name=op.f("uq_store_share_codes_profile_id")),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("store_share_codes")
    op.drop_index(
        "uq_store_checks_live",
        table_name="store_checks",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index("ix_store_checks_user_checked", table_name="store_checks")
    op.drop_index(op.f("ix_store_checks_profile_id"), table_name="store_checks")
    op.drop_table("store_checks")
