from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0060"
down_revision: str | Sequence[str] | None = "0057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("claims", sa.Column("filed_ip_hash", sa.LargeBinary(length=32), nullable=True))
    op.create_index(
        "ix_claims_filed_ip_hash",
        "claims",
        ["filed_ip_hash"],
        postgresql_where=sa.text("filed_ip_hash IS NOT NULL"),
    )
    op.create_index(
        "ix_otp_challenges_ip_created",
        "otp_challenges",
        ["ip_hash", "created_at"],
        postgresql_where=sa.text("ip_hash IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_otp_challenges_ip_created", table_name="otp_challenges")
    op.drop_index("ix_claims_filed_ip_hash", table_name="claims")
    op.drop_column("claims", "filed_ip_hash")
