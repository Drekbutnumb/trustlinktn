"""store public slug: the short name of a store's page on TrustLinkTN (/stores/<slug>)

Every store gets one when it opens (a store born here: its handle, at birth) and keeps it: the
share link and the printed QR code of the open screen never change. Backfill: the stores born
here (their handle). Also: the shop hashtags' DB cap becomes a loose 50 (the real limit is
the setting `store_hashtags_max`; a hard-coded 5 turned a raised setting into a 409).

Revision ID: 0024
Revises: 0023
Create Date: 2026-10-03
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0024"
down_revision: Union[str, Sequence[str], None] = "0023"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("store_details", sa.Column("slug", sa.String(length=80), nullable=True))
    op.create_index("uq_store_details_slug", "store_details", ["slug"], unique=True)
    op.execute(
        """
        UPDATE store_details d SET slug = p.current_handle
        FROM profiles p
        WHERE p.id = d.profile_id AND p.platform_code = 'trustlinktn'
          AND p.current_handle IS NOT NULL AND d.slug IS NULL
        """
    )
    op.drop_constraint(op.f("ck_store_details_hashtags_max"), "store_details", type_="check")
    op.create_check_constraint(
        op.f("ck_store_details_hashtags_max"), "store_details", "cardinality(hashtags) <= 50"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_store_details_hashtags_max"), "store_details", type_="check")
    op.execute("UPDATE store_details SET hashtags = hashtags[1:5] WHERE cardinality(hashtags) > 5")
    op.create_check_constraint(
        op.f("ck_store_details_hashtags_max"), "store_details", "cardinality(hashtags) <= 5"
    )
    op.drop_index("uq_store_details_slug", table_name="store_details")
    op.drop_column("store_details", "slug")
