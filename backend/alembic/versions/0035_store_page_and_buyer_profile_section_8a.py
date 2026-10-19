
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0035"
down_revision: str | Sequence[str] | None = "0034"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "store_details",
        sa.Column(
            "pinned_product_ids",
            sa.ARRAY(sa.Uuid()),
            server_default=sa.text("'{}'::uuid[]"),
            nullable=False,
        ),
    )
    op.add_column(
        "store_details",
        sa.Column(
            "showcase_blocks",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )
    op.add_column(
        "store_follows",
        sa.Column("notify_products", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column("users", sa.Column("bio", sa.String(length=120), nullable=True))
    op.add_column("users", sa.Column("profile_tint_code", sa.String(length=16), nullable=True))
    op.create_foreign_key(
        op.f("fk_users_profile_tint_code_store_tints"),
        "users",
        "store_tints",
        ["profile_tint_code"],
        ["code"],
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_users_profile_tint_code_store_tints"), "users", type_="foreignkey")
    op.drop_column("users", "profile_tint_code")
    op.drop_column("users", "bio")
    op.drop_column("store_follows", "notify_products")
    op.drop_column("store_details", "showcase_blocks")
    op.drop_column("store_details", "pinned_product_ids")
