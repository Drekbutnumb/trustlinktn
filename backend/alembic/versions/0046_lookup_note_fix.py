"""A build note left in a word: the English description of the identifier type "image_hash"
ended with "(step 6)" (migration 0002), shown now that an admin reads and edits the list in
/moderation/system > Listes. Only the seeded text is fixed (an admin's own words stay);
downgrade puts the note back on the same condition.

Revision ID: 0046
Revises: 0045
Create Date: 2026-10-08 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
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
    """Upgrade schema."""
    _set(WITH_NOTE, WITHOUT_NOTE)


def downgrade() -> None:
    """Downgrade schema."""
    _set(WITHOUT_NOTE, WITH_NOTE)
