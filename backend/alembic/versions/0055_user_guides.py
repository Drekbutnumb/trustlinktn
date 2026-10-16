"""The guide "Premiers pas" (2026-10-16): `user_guides`, where each account's guide stands.

One row per account and guide (`guide` "start" today), written by the account's first action on it
(`PUT /me/guide`); no row means the guide is new. The steps belong to the app (`chapter` and `step`
are its keys); the limits are settings (`services/guide/settings.py`): no column. Downgrade drops
the table (the older `user_tours` stay as they were).

Revision ID: 0055
Revises: 0054
Create Date: 2026-10-16 22:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0055"
down_revision: str | Sequence[str] | None = "0054"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "user_guides",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("guide", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="new", nullable=False),
        sa.Column("track", sa.String(length=16), nullable=True),
        sa.Column("chapter", sa.String(length=32), nullable=True),
        sa.Column("step", sa.String(length=48), nullable=True),
        sa.Column(
            "chapters_done",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("later_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("later_session_id", sa.String(length=64), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dismissed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('new', 'active', 'later', 'dismissed', 'finished')",
            name=op.f("ck_user_guides_status"),
        ),
        sa.CheckConstraint("later_count >= 0", name=op.f("ck_user_guides_later_count")),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_guides_user_id_users")
        ),
        sa.PrimaryKeyConstraint("user_id", "guide", name=op.f("pk_user_guides")),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("user_guides")
