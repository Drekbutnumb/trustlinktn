"""Indexes from the query budget audit (2026-10-07): a buyer's own orders newest first, the
delivered orders of a store by the day the buyer received them (the bench and the finished-orders
facts), and the images of one source (the copied-photo match reads one source; `bit_count` cannot
use an index). Downgrade drops them.

Revision ID: 0043
Revises: 0042
Create Date: 2026-10-07 04:40:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0043"
down_revision: str | Sequence[str] | None = "0042"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index(
        "ix_orders_buyer_user_created",
        "orders",
        ["buyer_user_id", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_orders_store_received",
        "orders",
        ["store_profile_id", "buyer_received_at"],
        unique=False,
        postgresql_where=sa.text("status = 'delivered' AND buyer_received_at IS NOT NULL"),
    )
    op.create_index("ix_images_source", "images", ["source"], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_images_source", table_name="images")
    op.drop_index(
        "ix_orders_store_received",
        table_name="orders",
        postgresql_where=sa.text("status = 'delivered' AND buyer_received_at IS NOT NULL"),
    )
    op.drop_index("ix_orders_buyer_user_created", table_name="orders")
