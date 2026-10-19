
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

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
