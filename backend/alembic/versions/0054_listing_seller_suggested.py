"""Marketplace listing -> seller (2026-10-16): the `same_listing` edge reason only suggests.

A listing's public page that names its seller (services/listing_seller) links the listing and
the seller's page as a `same_listing` edge. That link is read automatically from a page anyone
can edit, so it is never confirmed on its own: the reason no longer merges clusters
(`auto_cluster` false) and weighs like the other suggestions (0.5); a moderator confirms it. The
reason was not used before this revision. Downgrade restores the seed values (true, 1.0).

Revision ID: 0054
Revises: 0053
Create Date: 2026-10-16 20:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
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
