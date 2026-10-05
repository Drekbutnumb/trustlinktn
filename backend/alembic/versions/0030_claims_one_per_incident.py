"""Claims (build map CLM-1): one open claim per reporter, target AND incident.

Until now a reporter could keep only one open claim per target. Another incident on the same target
(another day, or another order) is a new claim: the index now includes the incident date and the order
(none counts as one value). The same incident twice stays refused (a double).

Downgrade: back to one open claim per target. It fails if the data now holds two open claims of one
reporter on one target (close one first).

Revision ID: 0030
Revises: 0029
Create Date: 2026-10-05
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0030"
down_revision: str | Sequence[str] | None = "0029"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OPEN = (
    "status IN ('submitted', 'awaiting_response', 'disputed') "
    "AND (carrier_code IS NULL OR direction <> 'to_delivery')"
)


def upgrade() -> None:
    op.drop_index("uq_claims_active_pair", table_name="claims")
    op.create_index(
        "uq_claims_active_pair",
        "claims",
        [
            "claimant_user_id",
            "target_identifier_id",
            "incident_date",
            sa.text("COALESCE(order_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
        ],
        unique=True,
        postgresql_where=sa.text(OPEN),
    )


def downgrade() -> None:
    op.drop_index("uq_claims_active_pair", table_name="claims")
    op.create_index(
        "uq_claims_active_pair",
        "claims",
        ["claimant_user_id", "target_identifier_id"],
        unique=True,
        postgresql_where=sa.text(OPEN),
    )
