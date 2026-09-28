"""payment_handle dormant: users don't share wallet/card details

Revision ID: 0003
Revises: 0002
Create Date: 2026-09-28

Code stays; reactivating is one UPDATE (active = true).
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "UPDATE identifier_types SET active = false, "
        "description = 'Wallet account (dormant: users don''t share wallet details)' "
        "WHERE code = 'payment_handle'"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE identifier_types SET active = true, "
        "description = 'Wallet account (D17, Flouci...)' WHERE code = 'payment_handle'"
    )
