from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0062"
down_revision: str | Sequence[str] | None = "0057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "lookalike_checks",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("verified_profile_id", sa.Uuid(), nullable=False),
        sa.Column("page_hmac", sa.LargeBinary(length=32), nullable=False),
        sa.Column("page_profile_id", sa.Uuid(), nullable=True),
        sa.Column("source", sa.String(length=8), nullable=False),
        sa.CheckConstraint("source IN ('lookup', 'card')", name=op.f("ck_lookalike_checks_source")),
        sa.ForeignKeyConstraint(
            ["verified_profile_id"],
            ["profiles.id"],
            name=op.f("fk_lookalike_checks_verified_profile_id_profiles"),
        ),
        sa.ForeignKeyConstraint(
            ["page_profile_id"],
            ["profiles.id"],
            name=op.f("fk_lookalike_checks_page_profile_id_profiles"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lookalike_checks")),
    )
    op.create_index(
        "ix_lookalike_checks_store",
        "lookalike_checks",
        ["verified_profile_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "refusal_counts",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("place", sa.String(length=16), nullable=False),
        sa.Column("count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.CheckConstraint("count >= 0", name=op.f("ck_refusal_counts_count")),
        sa.PrimaryKeyConstraint("day", "code", "place", name=op.f("pk_refusal_counts")),
    )


def downgrade() -> None:
    op.drop_table("refusal_counts")
    op.drop_index("ix_lookalike_checks_store", table_name="lookalike_checks")
    op.drop_table("lookalike_checks")
