
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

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
    _words(*NEW)


def downgrade() -> None:
    _words(*OLD)
