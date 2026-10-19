
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0025"
down_revision: Union[str, Sequence[str], None] = "0024"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "claims", sa.Column("unverified_published_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("claims", sa.Column("case_number", sa.String(length=24), nullable=True))
    op.add_column(
        "claims", sa.Column("public_names", postgresql.JSONB(astext_type=sa.Text()), nullable=True)
    )
    op.create_index(
        "uq_claims_case_number",
        "claims",
        ["case_number"],
        unique=True,
        postgresql_where=sa.text("case_number IS NOT NULL"),
    )
    op.execute("CREATE SEQUENCE claim_case_number_seq START 1")
    op.execute(
        """
        WITH eligible AS (
            SELECT c.id, coalesce(c.fast_tracked_at, c.reviewed_at, c.created_at) AS published
            FROM claims c
            JOIN identifiers i ON i.id = c.target_identifier_id
            WHERE c.visibility = 'public'
              AND c.status <> 'removed_by_moderation'
              AND c.case_number IS NULL
              AND ((c.direction = 'buyer_to_seller' AND i.type_code = 'profile')
                OR (c.direction = 'to_delivery' AND i.type_code = 'carrier'
                    AND c.carrier_code IS NOT NULL))
            ORDER BY c.created_at
        ), numbered AS (
            SELECT id, published, nextval('claim_case_number_seq') AS n FROM eligible
        )
        UPDATE claims c
        SET case_number = 'TL-' || to_char(numbered.published, 'YYYY') || '-'
                          || lpad(numbered.n::text, 4, '0')
        FROM numbered
        WHERE numbered.id = c.id
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE claims SET fast_tracked_at = unverified_published_at
        WHERE unverified_published_at IS NOT NULL AND fast_tracked_at IS NULL
        """
    )
    op.execute("DROP SEQUENCE IF EXISTS claim_case_number_seq")
    op.drop_index("uq_claims_case_number", table_name="claims")
    op.drop_column("claims", "public_names")
    op.drop_column("claims", "case_number")
    op.drop_column("claims", "unverified_published_at")
