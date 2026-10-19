from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0063"
down_revision: str | Sequence[str] | None = "0057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "client_errors",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("source", sa.String(length=8), nullable=False),
        sa.Column("context", sa.String(length=24), nullable=False),
        sa.Column("message", sa.String(length=500), nullable=False),
        sa.Column("stack", sa.Text(), nullable=True),
        sa.Column("route", sa.String(length=200), nullable=True),
        sa.Column("build", sa.String(length=64), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.CheckConstraint("source IN ('web', 'app')", name="ck_client_errors_source"),
        sa.PrimaryKeyConstraint("id", name="pk_client_errors"),
    )
    op.create_index("ix_client_errors_created", "client_errors", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_client_errors_created", table_name="client_errors")
    op.drop_table("client_errors")
