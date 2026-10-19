from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0061"
down_revision: str | Sequence[str] | None = "0057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("phone_since", sa.DateTime(timezone=True), nullable=True))
    op.execute(
        "UPDATE users u SET phone_since = changed.at FROM ("
        "SELECT target_id, max(created_at) AS at FROM audit_log "
        "WHERE action = 'account.phone_changed' AND target_type = 'user' GROUP BY target_id"
        ") changed WHERE changed.target_id = u.id::text"
    )


def downgrade() -> None:
    op.drop_column("users", "phone_since")
