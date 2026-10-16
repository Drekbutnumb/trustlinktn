"""Website holes, package "marche-and-checkout" (2026-10-16).

A placeholder kept in the chain so the four packages built at the same time never fork it. This
package needed no schema change: "reçu comme sur la photo" per product, "a commandé", a buyer's
first words, the originals flag and the buyers' photos are read from existing tables (orders,
order lines, reviews, comments, the image index), and the new filters' tunables
(`market_as_pictured_min_answers`, `market_buyer_photos_max`, `market_fast_delivery_days`,
`market_filter_fields`, `market_filter_values_max`) are code defaults an admin overrides with a
`settings` row. Upgrade and downgrade are no-ops.

Revision ID: 0050
Revises: 0049
Create Date: 2026-10-16 05:00:00.000000

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "0050"
down_revision: str | Sequence[str] | None = "0049"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema: nothing to change (see the module's words)."""


def downgrade() -> None:
    """Downgrade schema: nothing to undo."""
