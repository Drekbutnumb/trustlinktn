
from collections.abc import Sequence

from alembic import op

revision: str = "0054"
down_revision: str | Sequence[str] | None = "0053"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "UPDATE edge_reasons SET auto_cluster = false, default_weight = 0.5 "
        "WHERE code = 'same_listing'"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE edge_reasons SET auto_cluster = true, default_weight = 1.0 "
        "WHERE code = 'same_listing'"
    )
