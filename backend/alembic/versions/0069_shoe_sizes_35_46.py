from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0069"
down_revision: str | Sequence[str] | None = "0068"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SIZES = (("35", 5), ("46", 110))


def upgrade() -> None:
    values = sa.table(
        "product_option_values",
        sa.column("axis_code", sa.String),
        sa.column("code", sa.String),
        sa.column("sort", sa.SmallInteger),
        sa.column("name_fr", sa.String),
        sa.column("name_ar", sa.String),
        sa.column("name_en", sa.String),
        sa.column("active", sa.Boolean),
    )
    op.bulk_insert(
        values,
        [
            {
                "axis_code": "size_shoes",
                "code": code,
                "sort": sort,
                "name_fr": code,
                "name_ar": code,
                "name_en": code,
                "active": True,
            }
            for code, sort in SIZES
        ],
    )


def downgrade() -> None:
    op.execute(
        "DELETE FROM product_option_values WHERE axis_code = 'size_shoes' AND code IN ('35', '46')"
    )
