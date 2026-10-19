
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0026"
down_revision: str | Sequence[str] | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("UPDATE claim_types SET response_window_days = 10 WHERE response_window_days = 14")
    op.alter_column("claim_types", "response_window_days", server_default=sa.text("10"))


def downgrade() -> None:
    op.alter_column("claim_types", "response_window_days", server_default=sa.text("14"))
    op.execute("UPDATE claim_types SET response_window_days = 14 WHERE response_window_days = 10")
