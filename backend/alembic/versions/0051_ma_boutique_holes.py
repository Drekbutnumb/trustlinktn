"""Website holes, package "ma-boutique-products-and-tabs" (2026-10-16).

- `store_details`: the planned holidays (`holiday_from`, `holiday_until`: Tunis days, both
  included; both or none) and what paused the store (`pause_source`: `owner` or `holiday`). A
  store paused before this revision keeps `pause_source` null (read as the owner's pause).
- `store_task_snoozes`: the tasks of "Aujourd'hui" an owner put off until a time ("Rappeler
  demain"); "Les remettre" fills `cleared_at` (never deleted).
- `conversation_auto_replies`: the night reply a store asked for, written once per conversation
  and quiet window, apart from the messages (it never counts as the store's answer).

The night reply's switch, its hours and its words are data (`store_details.rules`, settings): no
column. Downgrade drops the two tables, the constraint and the three columns.

Revision ID: 0051
Revises: 0050
Create Date: 2026-10-16 05:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0051"
down_revision: str | Sequence[str] | None = "0050"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("store_details", sa.Column("holiday_from", sa.Date(), nullable=True))
    op.add_column("store_details", sa.Column("holiday_until", sa.Date(), nullable=True))
    op.add_column("store_details", sa.Column("pause_source", sa.String(length=16), nullable=True))
    op.create_check_constraint(
        op.f("ck_store_details_holidays_range"),
        "store_details",
        "(holiday_from IS NULL AND holiday_until IS NULL) OR "
        "(holiday_from IS NOT NULL AND holiday_until IS NOT NULL "
        "AND holiday_from <= holiday_until)",
    )

    op.create_table(
        "store_task_snoozes",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("task_key", sa.String(length=120), nullable=False),
        sa.Column("until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("cleared_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["profiles.id"],
            name=op.f("fk_store_task_snoozes_profile_id_profiles"),
        ),
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name=op.f("fk_store_task_snoozes_created_by_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_store_task_snoozes")),
    )
    op.create_index(
        "ix_store_task_snoozes_live",
        "store_task_snoozes",
        ["profile_id", "until"],
        unique=False,
    )

    op.create_table(
        "conversation_auto_replies",
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["conversations.id"],
            name=op.f("fk_conversation_auto_replies_conversation_id_conversations"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_conversation_auto_replies")),
    )
    op.create_index(
        "ix_conversation_auto_replies_conv",
        "conversation_auto_replies",
        ["conversation_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_conversation_auto_replies_conv", table_name="conversation_auto_replies")
    op.drop_table("conversation_auto_replies")
    op.drop_index("ix_store_task_snoozes_live", table_name="store_task_snoozes")
    op.drop_table("store_task_snoozes")
    op.drop_constraint(op.f("ck_store_details_holidays_range"), "store_details", type_="check")
    op.drop_column("store_details", "pause_source")
    op.drop_column("store_details", "holiday_until")
    op.drop_column("store_details", "holiday_from")
