
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0039"
down_revision: str | Sequence[str] | None = "0038"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("remitted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "orders", sa.Column("remitted_amount", sa.Numeric(precision=12, scale=3), nullable=True)
    )
    op.add_column(
        "orders", sa.Column("return_received_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "store_details",
        sa.Column(
            "rules",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
    )
    op.add_column(
        "store_details",
        sa.Column("weekly_summary", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("store_details", "weekly_summary")
    op.drop_column("store_details", "rules")
    op.drop_column("orders", "return_received_at")
    op.drop_column("orders", "remitted_amount")
    op.drop_column("orders", "remitted_at")
