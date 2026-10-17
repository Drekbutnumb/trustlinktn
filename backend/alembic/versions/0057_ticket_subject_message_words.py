"""The ticket subject `message`: "Un message" / "رسالة" / "A message" (2026-10-17). A message is
reported from a conversation, and a conversation is about a product question or an order: the
older words ("Un message d'une commande") were wrong for a product question. Only the words change
(the code, its reasons and its target stay). Downgrade puts the older words back.

Revision ID: 0057
Revises: 0056
Create Date: 2026-10-17 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0057"
down_revision: str | Sequence[str] | None = "0056"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW = ("Un message", "رسالة", "A message")
OLD = ("Un message d'une commande", "رسالة في طلب", "A message of an order")


def _words(fr: str, ar: str, en: str) -> None:
    op.get_bind().execute(
        sa.text(
            "UPDATE ticket_subjects SET name_fr = :fr, name_ar = :ar, name_en = :en "
            "WHERE code = 'message'"
        ),
        {"fr": fr, "ar": ar, "en": en},
    )


def upgrade() -> None:
    """Upgrade schema."""
    _words(*NEW)


def downgrade() -> None:
    """Downgrade schema."""
    _words(*OLD)
