
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0043"
down_revision: str | Sequence[str] | None = "0042"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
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
    op.drop_index("ix_images_source", table_name="images")
    op.drop_index(
        "ix_orders_store_received",
        table_name="orders",
        postgresql_where=sa.text("status = 'delivered' AND buyer_received_at IS NOT NULL"),
    )
    op.drop_index("ix_orders_buyer_user_created", table_name="orders")
