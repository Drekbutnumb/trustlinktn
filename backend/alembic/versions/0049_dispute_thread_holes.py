"""Website holes, package "disputes-thread-and-mes-litiges" (2026-10-16).

The dispute page's "Signaler une info personnelle visible": a ticket subject `personal_info`
that points at a public dispute (`target_type` "dispute": a claim with a case number, named by
its id or by its public link), with its reasons (what is visible: a number, a name, an address,
an e-mail, a face, something else). Lookup rows only: no schema change. No proof is asked: the
public dispute itself shows it.

Downgrade: the tickets already filed under it move to the closest older subject (a post or a
comment showing "a phone number or an address"), then the rows go.

Revision ID: 0049
Revises: 0048
Create Date: 2026-10-16 05:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0049"
down_revision: str | Sequence[str] | None = "0048"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SUBJECT = "personal_info"
# code, fr, ar, en, target type, proof required, sort (between "delivery" 70 and "account" 80)
SUBJECT_ROW = (
    SUBJECT,
    "Une info personnelle visible",
    "معلومة شخصية ظاهرة",
    "Personal information on show",
    "dispute",
    False,
    75,
)
# code, fr, ar, en
REASONS = [
    ("personal_info_phone", "Un numéro de téléphone", "رقم هاتف", "A phone number"),
    ("personal_info_name", "Un nom ou un prénom", "اسم أو لقب", "A name"),
    ("personal_info_address", "Une adresse", "عنوان", "An address"),
    ("personal_info_email", "Une adresse e-mail", "عنوان بريد إلكتروني", "An e-mail address"),
    ("personal_info_face", "Un visage sur une photo", "وجه في صورة", "A face in a photo"),
    ("personal_info_other", "Autre chose", "شيء آخر", "Something else"),
]
# Where a ticket filed under the subject goes on downgrade (rows of migration 0034).
FALLBACK_SUBJECT, FALLBACK_REASON = "post", "post_contact"


def _labelled(name: str, *extra: sa.Column) -> sa.Table:
    return sa.table(
        name,
        sa.column("code", sa.String),
        sa.column("sort", sa.SmallInteger),
        sa.column("name_fr", sa.String),
        sa.column("name_ar", sa.String),
        sa.column("name_en", sa.String),
        *extra,
    )


def upgrade() -> None:
    """Upgrade schema."""
    code, fr, ar, en, target_type, proof, sort = SUBJECT_ROW
    op.bulk_insert(
        _labelled(
            "ticket_subjects",
            sa.column("target_type", sa.String),
            sa.column("proof_required", sa.Boolean),
        ),
        [
            {
                "code": code,
                "sort": sort,
                "name_fr": fr,
                "name_ar": ar,
                "name_en": en,
                "target_type": target_type,
                "proof_required": proof,
            }
        ],
    )
    op.bulk_insert(
        _labelled("ticket_reasons", sa.column("subject_code", sa.String)),
        [
            {
                "code": c,
                "sort": (i + 1) * 10,
                "name_fr": r_fr,
                "name_ar": r_ar,
                "name_en": r_en,
                "subject_code": SUBJECT,
            }
            for i, (c, r_fr, r_ar, r_en) in enumerate(REASONS)
        ],
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.execute(
        sa.text(
            "UPDATE tickets SET subject_code = :subject, reason_code = :reason "
            "WHERE subject_code = :gone"
        ).bindparams(subject=FALLBACK_SUBJECT, reason=FALLBACK_REASON, gone=SUBJECT)
    )
    op.execute(
        sa.text("DELETE FROM ticket_reasons WHERE subject_code = :gone").bindparams(gone=SUBJECT)
    )
    op.execute(sa.text("DELETE FROM ticket_subjects WHERE code = :gone").bindparams(gone=SUBJECT))
