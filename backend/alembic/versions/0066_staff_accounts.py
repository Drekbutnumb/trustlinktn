from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0066"
down_revision: str | Sequence[str] | None = "0065"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PLACEHOLDER_SOURCE = "staff_downgrade"


def upgrade() -> None:
    op.alter_column("users", "phone_identifier_id", existing_type=sa.Uuid(), nullable=True)
    op.create_check_constraint(
        "ck_users_phone_or_staff",
        "users",
        "phone_identifier_id IS NOT NULL OR role_code IN ('moderator', 'admin')",
    )
    op.add_column("users", sa.Column("email_code_on_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    phoneless = bind.execute(sa.text("SELECT id FROM users WHERE phone_identifier_id IS NULL"))
    for (user_id,) in phoneless.all():
        marker = f"staff-without-phone:{user_id}"
        placeholder_id = bind.execute(
            sa.text(
                "INSERT INTO identifiers (type_code, value_hmac, hmac_key_version, "
                "value_encrypted, display_hint, first_source, deleted_at) "
                "VALUES ('phone', sha256(convert_to(:marker, 'UTF8')), 1, "
                "convert_to(:marker, 'UTF8'), 'no phone', :source, now()) RETURNING id"
            ),
            {"marker": marker, "source": PLACEHOLDER_SOURCE},
        ).scalar_one()
        bind.execute(
            sa.text("UPDATE users SET phone_identifier_id = :ident WHERE id = :user"),
            {"ident": placeholder_id, "user": user_id},
        )
    op.drop_column("users", "email_code_on_at")
    op.drop_constraint("ck_users_phone_or_staff", "users", type_="check")
    op.alter_column("users", "phone_identifier_id", existing_type=sa.Uuid(), nullable=False)
