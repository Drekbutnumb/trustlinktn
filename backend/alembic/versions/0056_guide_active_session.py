"""The guide "Premiers pas": `user_guides.active_session_id`, the sign-in the guide last moved
in (2026-10-16). A guide left half-way offers "Reprendre" by itself at the next sign-in only,
never again in the same one (the rehearsal: it reopened on every page load). Downgrade drops the
column.

Revision ID: 0056
Revises: 0055
Create Date: 2026-10-16 23:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0056"
down_revision: str | Sequence[str] | None = "0055"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "user_guides", sa.Column("active_session_id", sa.String(length=64), nullable=True)
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("user_guides", "active_session_id")
