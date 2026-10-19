
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0046"
down_revision: str | Sequence[str] | None = "0045"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

WITH_NOTE = "Perceptual image hash (step 6)"
WITHOUT_NOTE = "Perceptual image hash"


def _set(old: str, new: str) -> None:
    op.get_bind().execute(
        sa.text(
            "UPDATE identifier_types SET description = :new "
            "WHERE code = 'image_hash' AND description = :old"
        ),
        {"old": old, "new": new},
    )


def upgrade() -> None:
    _set(WITH_NOTE, WITHOUT_NOTE)


def downgrade() -> None:
    _set(WITHOUT_NOTE, WITH_NOTE)
