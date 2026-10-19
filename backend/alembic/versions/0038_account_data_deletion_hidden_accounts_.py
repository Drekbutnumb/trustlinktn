
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0038"
down_revision: str | Sequence[str] | None = "0037"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "data_exports",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="queued", nullable=False),
        sa.Column("ready_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("object_key", sa.String(length=300), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("error", sa.String(length=200), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('queued', 'ready', 'failed', 'expired')",
            name=op.f("ck_data_exports_status"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_data_exports_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_data_exports")),
    )
    op.create_index("ix_data_exports_user", "data_exports", ["user_id", "created_at"], unique=False)
    op.create_table(
        "user_hides",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("hidden_user_id", sa.Uuid(), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("user_id <> hidden_user_id", name=op.f("ck_user_hides_not_self")),
        sa.ForeignKeyConstraint(
            ["hidden_user_id"], ["users.id"], name=op.f("fk_user_hides_hidden_user_id_users")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_hides_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_hides")),
    )
    op.create_index(op.f("ix_user_hides_user_id"), "user_hides", ["user_id"], unique=False)
    op.create_index(
        "uq_user_hides_live",
        "user_hides",
        ["user_id", "hidden_user_id"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.add_column(
        "store_details",
        sa.Column(
            "show_phone_without_click",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
    )
    op.add_column(
        "store_details",
        sa.Column("public_questions", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.add_column(
        "store_details",
        sa.Column("daily_summary", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.add_column(
        "users", sa.Column("deletion_requested_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("users", sa.Column("deletion_due_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "deleted_at")
    op.drop_column("users", "deletion_due_at")
    op.drop_column("users", "deletion_requested_at")
    op.drop_column("store_details", "daily_summary")
    op.drop_column("store_details", "public_questions")
    op.drop_column("store_details", "show_phone_without_click")
    op.drop_index(
        "uq_user_hides_live",
        table_name="user_hides",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_user_hides_user_id"), table_name="user_hides")
    op.drop_table("user_hides")
    op.drop_index("ix_data_exports_user", table_name="data_exports")
    op.drop_table("data_exports")
