
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0056"
down_revision: str | Sequence[str] | None = "0055"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "user_guides", sa.Column("active_session_id", sa.String(length=64), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("user_guides", "active_session_id")
