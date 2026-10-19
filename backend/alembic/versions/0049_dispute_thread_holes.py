
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0049"
down_revision: str | Sequence[str] | None = "0048"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SUBJECT = "personal_info"
SUBJECT_ROW = (
    SUBJECT,
    "Une info personnelle visible",
    "معلومة شخصية ظاهرة",
    "Personal information on show",
    "dispute",
    False,
    75,
)
REASONS = [
    ("personal_info_phone", "Un numéro de téléphone", "رقم هاتف", "A phone number"),
    ("personal_info_name", "Un nom ou un prénom", "اسم أو لقب", "A name"),
    ("personal_info_address", "Une adresse", "عنوان", "An address"),
    ("personal_info_email", "Une adresse e-mail", "عنوان بريد إلكتروني", "An e-mail address"),
    ("personal_info_face", "Un visage sur une photo", "وجه في صورة", "A face in a photo"),
    ("personal_info_other", "Autre chose", "شيء آخر", "Something else"),
]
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
