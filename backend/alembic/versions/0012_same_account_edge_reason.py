"""same account edge reason

Revision ID: 0012
Revises: 0011
Create Date: 2026-09-28 21:28:18.985474

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0012'
down_revision: Union[str, Sequence[str], None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.bulk_insert(
        sa.table("edge_reasons", sa.column("code"), sa.column("description"),
                 sa.column("auto_cluster"), sa.column("default_weight")),
        [{"code": "same_account",
          "description": "Same platform account id seen under different handles (renamed)",
          "auto_cluster": True, "default_weight": 1.0}],
    )


def downgrade() -> None:
    op.execute("DELETE FROM edge_reasons WHERE code = 'same_account'")
