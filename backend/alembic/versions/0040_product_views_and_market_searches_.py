
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0040"
down_revision: str | Sequence[str] | None = "0039"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "market_searches",
        sa.Column("q", sa.String(length=120), nullable=False),
        sa.Column("results", sa.Integer(), nullable=False),
        sa.Column("category_code", sa.String(length=32), nullable=True),
        sa.Column("governorate_code", sa.String(length=32), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["governorate_code"],
            ["governorates.code"],
            name=op.f("fk_market_searches_governorate_code_governorates"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_market_searches")),
    )
    op.create_index("ix_market_searches_time", "market_searches", ["created_at"], unique=False)
    op.create_table(
        "product_views",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("store_profile_id", sa.Uuid(), nullable=False),
        sa.Column("viewer_key", sa.String(length=64), nullable=False),
        sa.Column("place", sa.String(length=16), nullable=False),
        sa.Column("governorate_code", sa.String(length=32), nullable=True),
        sa.Column("opened", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["governorate_code"],
            ["governorates.code"],
            name=op.f("fk_product_views_governorate_code_governorates"),
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_product_views_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["store_profile_id"],
            ["profiles.id"],
            name=op.f("fk_product_views_store_profile_id_profiles"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_views")),
    )
    op.create_index(
        "ix_product_views_product_time", "product_views", ["product_id", "created_at"], unique=False
    )
    op.create_index(
        "ix_product_views_store_time",
        "product_views",
        ["store_profile_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_product_views_store_time", table_name="product_views")
    op.drop_index("ix_product_views_product_time", table_name="product_views")
    op.drop_table("product_views")
    op.drop_index("ix_market_searches_time", table_name="market_searches")
    op.drop_table("market_searches")
