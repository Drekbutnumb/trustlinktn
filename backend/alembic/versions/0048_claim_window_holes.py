"""Website holes, package "claim-window" (2026-10-16).

A placeholder kept in the chain so the four packages built at the same time never fork it: the
package's builder fills upgrade() / downgrade(); without a schema change it stays a no-op.

Revision ID: 0048
Revises: 0047
Create Date: 2026-10-16 05:00:00.000000

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "0048"
down_revision: str | Sequence[str] | None = "0047"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""


def downgrade() -> None:
    """Downgrade schema."""
