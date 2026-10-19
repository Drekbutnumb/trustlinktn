
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0041"
down_revision: str | Sequence[str] | None = "0040"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CHANNELS = [
    ("facebook", "Facebook", "فيسبوك", "Facebook"),
    ("instagram", "Instagram", "إنستغرام", "Instagram"),
    ("tiktok", "TikTok", "تيك توك", "TikTok"),
    ("phone", "Téléphone", "الهاتف", "Phone"),
    ("whatsapp", "WhatsApp", "واتساب", "WhatsApp"),
    ("shop", "En boutique", "في المحل", "In the shop"),
    ("other", "Autre", "آخر", "Other"),
]
PREPARATION_DELAYS = [
    ("h24", 24, "24 h", "24 ساعة", "24 h"),
    ("h48", 48, "48 h", "48 ساعة", "48 h"),
    ("h72", 72, "72 h", "72 ساعة", "72 h"),
    ("made_to_order", None, "Sur commande", "حسب الطلب", "Made to order"),
]


def upgrade() -> None:
    op.create_table(
        "order_channels",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_order_channels")),
    )
    channels = sa.table(
        "order_channels",
        sa.column("code", sa.String),
        sa.column("name_fr", sa.String),
        sa.column("name_ar", sa.String),
        sa.column("name_en", sa.String),
        sa.column("sort", sa.SmallInteger),
        sa.column("active", sa.Boolean),
    )
    op.bulk_insert(
        channels,
        [
            {
                "code": c,
                "name_fr": fr,
                "name_ar": ar,
                "name_en": en,
                "sort": (i + 1) * 10,
                "active": True,
            }
            for i, (c, fr, ar, en) in enumerate(CHANNELS)
        ],
    )
    op.add_column("orders", sa.Column("channel_code", sa.String(length=32), nullable=True))
    op.create_foreign_key(
        op.f("fk_orders_channel_code_order_channels"),
        "orders",
        "order_channels",
        ["channel_code"],
        ["code"],
    )
    op.create_table(
        "preparation_delays",
        sa.Column("hours", sa.SmallInteger(), nullable=True),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_preparation_delays")),
    )
    delays = sa.table(
        "preparation_delays",
        sa.column("code", sa.String),
        sa.column("hours", sa.SmallInteger),
        sa.column("name_fr", sa.String),
        sa.column("name_ar", sa.String),
        sa.column("name_en", sa.String),
        sa.column("sort", sa.SmallInteger),
        sa.column("active", sa.Boolean),
    )
    op.bulk_insert(
        delays,
        [
            {
                "code": code,
                "hours": hours,
                "name_fr": fr,
                "name_ar": ar,
                "name_en": en,
                "sort": (i + 1) * 10,
                "active": True,
            }
            for i, (code, hours, fr, ar, en) in enumerate(PREPARATION_DELAYS)
        ],
    )
    op.create_table(
        "product_view_days",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("store_profile_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("place", sa.String(length=16), nullable=False),
        sa.Column("governorate_code", sa.String(length=32), nullable=True),
        sa.Column("views", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("people", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("opened", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["governorate_code"],
            ["governorates.code"],
            name=op.f("fk_product_view_days_governorate_code_governorates"),
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_product_view_days_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["store_profile_id"],
            ["profiles.id"],
            name=op.f("fk_product_view_days_store_profile_id_profiles"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_view_days")),
    )
    op.create_index(
        "ix_product_view_days_store_day",
        "product_view_days",
        ["store_profile_id", "day"],
        unique=False,
    )
    op.create_index(
        "uq_product_view_days_cell",
        "product_view_days",
        ["product_id", "day", "place", "governorate_code"],
        unique=True,
        postgresql_nulls_not_distinct=True,
    )
    op.add_column("orders", sa.Column("parcel_photo_evidence_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_orders_parcel_photo_evidence_id_evidence"),
        "orders",
        "evidence",
        ["parcel_photo_evidence_id"],
        ["id"],
    )
    op.add_column(
        "products",
        sa.Column("preparation_code", sa.String(length=32), server_default="h24", nullable=False),
    )
    op.add_column(
        "products",
        sa.Column("free_delivery", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "products",
        sa.Column("exchange", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "products",
        sa.Column("own_delivery", sa.Boolean(), nullable=True),
    )
    op.add_column(
        "products",
        sa.Column("shop_pickup", sa.Boolean(), nullable=True),
    )
    op.create_foreign_key(
        op.f("fk_products_preparation_code_preparation_delays"),
        "products",
        "preparation_delays",
        ["preparation_code"],
        ["code"],
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_orders_channel_code_order_channels"), "orders", type_="foreignkey")
    op.drop_column("orders", "channel_code")
    op.drop_table("order_channels")
    op.drop_constraint(
        op.f("fk_products_preparation_code_preparation_delays"), "products", type_="foreignkey"
    )
    op.drop_column("products", "shop_pickup")
    op.drop_column("products", "own_delivery")
    op.drop_column("products", "exchange")
    op.drop_column("products", "free_delivery")
    op.drop_column("products", "preparation_code")
    op.drop_constraint(
        op.f("fk_orders_parcel_photo_evidence_id_evidence"), "orders", type_="foreignkey"
    )
    op.drop_column("orders", "parcel_photo_evidence_id")
    op.drop_index(
        "uq_product_view_days_cell",
        table_name="product_view_days",
        postgresql_nulls_not_distinct=True,
    )
    op.drop_index("ix_product_view_days_store_day", table_name="product_view_days")
    op.drop_table("product_view_days")
    op.drop_table("preparation_delays")
