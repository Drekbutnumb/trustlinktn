
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0033"
down_revision: str | Sequence[str] | None = "0032"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


STATUSES = [
    ("pending_confirmation", "Passée", "مُرسلة", "Placed", True),
    ("confirmed", "Confirmée", "مؤكَّدة", "Confirmed", True),
    ("shipped", "Remise au livreur", "سُلّمت للموزّع", "With the courier", True),
    ("delivered", "Livrée", "وصلت", "Delivered", True),
    ("refused", "Refusée à la livraison", "رُفضت عند التسليم", "Refused at the door", False),
    ("returned", "Colis retourné", "طرد مُرجَع", "Parcel returned", False),
    ("cancelled", "Annulée", "ملغاة", "Cancelled", False),
    ("declined", "Refusée par la boutique", "رفضها المتجر", "Declined by the store", False),
    ("not_picked_up", "Non retirée", "لم تُستلم من المتجر", "Not picked up", False),
]
OLD = (
    "pending_confirmation",
    "confirmed",
    "shipped",
    "delivered",
    "refused",
    "returned",
    "cancelled",
)


def upgrade() -> None:
    op.create_table(
        "order_statuses",
        sa.Column("open", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("name_fr", sa.String(length=64), nullable=False),
        sa.Column("name_ar", sa.String(length=64), nullable=False),
        sa.Column("name_en", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("code", name=op.f("pk_order_statuses")),
    )
    op.bulk_insert(
        sa.table(
            "order_statuses",
            sa.column("code", sa.String),
            sa.column("sort", sa.SmallInteger),
            sa.column("name_fr", sa.String),
            sa.column("name_ar", sa.String),
            sa.column("name_en", sa.String),
            sa.column("active", sa.Boolean),
            sa.column("open", sa.Boolean),
        ),
        [
            {
                "code": c,
                "sort": (i + 1) * 10,
                "name_fr": fr,
                "name_ar": ar,
                "name_en": en,
                "active": True,
                "open": o,
            }
            for i, (c, fr, ar, en, o) in enumerate(STATUSES)
        ],
    )
    op.drop_constraint(op.f("ck_orders_status"), "orders", type_="check")
    op.create_table(
        "order_contact_views",
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("viewer_user_id", sa.Uuid(), nullable=False),
        sa.Column("field", sa.String(length=8), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "field IN ('phone', 'address', 'record')", name=op.f("ck_order_contact_views_field")
        ),
        sa.ForeignKeyConstraint(
            ["order_id"], ["orders.id"], name=op.f("fk_order_contact_views_order_id_orders")
        ),
        sa.ForeignKeyConstraint(
            ["viewer_user_id"],
            ["users.id"],
            name=op.f("fk_order_contact_views_viewer_user_id_users"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_order_contact_views")),
    )
    op.create_index(
        op.f("ix_order_contact_views_order_id"), "order_contact_views", ["order_id"], unique=False
    )
    op.create_table(
        "basket_lines",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("options", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("quantity", sa.SmallInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("quantity > 0", name=op.f("ck_basket_lines_quantity")),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_basket_lines_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_basket_lines_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_basket_lines")),
    )
    op.create_index(op.f("ix_basket_lines_user_id"), "basket_lines", ["user_id"], unique=False)
    op.create_index(
        "uq_basket_lines_live",
        "basket_lines",
        ["user_id", "product_id", sa.literal_column("COALESCE(options, '{}'::jsonb)")],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.create_table(
        "order_lines",
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("variant_id", sa.Uuid(), nullable=True),
        sa.Column(
            "options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("unit_price", sa.Numeric(precision=10, scale=3), nullable=False),
        sa.Column("quantity", sa.SmallInteger(), nullable=False),
        sa.Column("stock_returned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.CheckConstraint("quantity > 0", name=op.f("ck_order_lines_quantity")),
        sa.CheckConstraint("unit_price > 0", name=op.f("ck_order_lines_unit_price")),
        sa.ForeignKeyConstraint(
            ["order_id"], ["orders.id"], name=op.f("fk_order_lines_order_id_orders")
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_order_lines_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["variant_id"],
            ["product_variants.id"],
            name=op.f("fk_order_lines_variant_id_product_variants"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_order_lines")),
    )
    op.create_index(op.f("ix_order_lines_order_id"), "order_lines", ["order_id"], unique=False)
    op.create_index(op.f("ix_order_lines_product_id"), "order_lines", ["product_id"], unique=False)
    op.add_column(
        "orders", sa.Column("source", sa.String(length=8), server_default="book", nullable=False)
    )
    op.add_column("orders", sa.Column("delivery_mode_code", sa.String(length=32), nullable=True))
    op.add_column("orders", sa.Column("governorate_code", sa.String(length=32), nullable=True))
    op.add_column("orders", sa.Column("delivery_encrypted", sa.LargeBinary(), nullable=True))
    op.add_column("orders", sa.Column("delivery_note", sa.Text(), nullable=True))
    op.add_column("orders", sa.Column("subtotal", sa.Numeric(precision=12, scale=3), nullable=True))
    op.add_column("orders", sa.Column("fee", sa.Numeric(precision=12, scale=3), nullable=True))
    op.add_column("orders", sa.Column("expected_on", sa.Date(), nullable=True))
    op.add_column("orders", sa.Column("consent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("access_until", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("commitment_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("shipped_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("as_pictured", sa.Boolean(), nullable=True))
    op.add_column("orders", sa.Column("as_pictured_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("orders", sa.Column("as_pictured_media_id", sa.Uuid(), nullable=True))
    op.add_column("orders", sa.Column("store_went_well", sa.Boolean(), nullable=True))
    op.add_column(
        "orders", sa.Column("store_answered_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "orders",
        sa.Column("went_well_auto", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "orders", sa.Column("outcome_shown_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.alter_column(
        "orders",
        "status",
        existing_type=sa.VARCHAR(length=24),
        type_=sa.String(length=32),
        existing_nullable=False,
        existing_server_default=sa.text("'pending_confirmation'::character varying"),
    )
    op.create_foreign_key(
        op.f("fk_orders_governorate_code_governorates"),
        "orders",
        "governorates",
        ["governorate_code"],
        ["code"],
    )
    op.create_foreign_key(
        op.f("fk_orders_delivery_mode_code_delivery_modes"),
        "orders",
        "delivery_modes",
        ["delivery_mode_code"],
        ["code"],
    )
    op.create_foreign_key(
        op.f("fk_orders_as_pictured_media_id_media"),
        "orders",
        "media",
        ["as_pictured_media_id"],
        ["id"],
    )
    op.create_foreign_key(
        op.f("fk_orders_status_order_statuses"), "orders", "order_statuses", ["status"], ["code"]
    )
    op.create_check_constraint("source", "orders", "source IN ('book', 'market')")
    op.bulk_insert(
        sa.table("evidence_kinds", sa.column("code"), sa.column("description")),
        [
            {
                "code": "order_record",
                "description": "The record of a Marché order (lines, prices, fee, steps, "
                "tracking), made by TrustLinkTN when a claim is filed from the order",
            }
        ],
    )


def downgrade() -> None:
    op.execute("DELETE FROM order_contact_views")
    op.execute("UPDATE evidence SET kind_code = 'other' WHERE kind_code = 'order_record'")
    op.execute("DELETE FROM evidence_kinds WHERE code = 'order_record'")
    op.execute("DELETE FROM order_lines")
    op.execute("DELETE FROM basket_lines")
    op.execute(
        "DELETE FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE source = 'market')"
    )
    op.execute(
        "UPDATE store_ratings SET order_id = NULL"
        " WHERE order_id IN (SELECT id FROM orders WHERE source = 'market')"
    )
    op.execute("DELETE FROM orders WHERE source = 'market'")
    old = ", ".join(f"'{c}'" for c in OLD)
    op.execute(f"UPDATE orders SET status = 'cancelled' WHERE status NOT IN ({old})")
    op.drop_constraint(op.f("ck_orders_source"), "orders", type_="check")
    op.drop_constraint(op.f("fk_orders_status_order_statuses"), "orders", type_="foreignkey")
    op.drop_constraint(op.f("fk_orders_as_pictured_media_id_media"), "orders", type_="foreignkey")
    op.drop_constraint(
        op.f("fk_orders_delivery_mode_code_delivery_modes"), "orders", type_="foreignkey"
    )
    op.drop_constraint(
        op.f("fk_orders_governorate_code_governorates"), "orders", type_="foreignkey"
    )
    op.alter_column(
        "orders",
        "status",
        existing_type=sa.String(length=32),
        type_=sa.VARCHAR(length=24),
        existing_nullable=False,
        existing_server_default=sa.text("'pending_confirmation'::character varying"),
    )
    op.drop_column("orders", "outcome_shown_at")
    op.drop_column("orders", "went_well_auto")
    op.drop_column("orders", "store_answered_at")
    op.drop_column("orders", "store_went_well")
    op.drop_column("orders", "as_pictured_media_id")
    op.drop_column("orders", "as_pictured_at")
    op.drop_column("orders", "as_pictured")
    op.drop_column("orders", "closed_at")
    op.drop_column("orders", "cancelled_at")
    op.drop_column("orders", "shipped_at")
    op.drop_column("orders", "confirmed_at")
    op.drop_column("orders", "commitment_at")
    op.drop_column("orders", "access_until")
    op.drop_column("orders", "consent_at")
    op.drop_column("orders", "expected_on")
    op.drop_column("orders", "fee")
    op.drop_column("orders", "subtotal")
    op.drop_column("orders", "delivery_note")
    op.drop_column("orders", "delivery_encrypted")
    op.drop_column("orders", "governorate_code")
    op.drop_column("orders", "delivery_mode_code")
    op.drop_column("orders", "source")
    op.drop_index(op.f("ix_order_lines_product_id"), table_name="order_lines")
    op.drop_index(op.f("ix_order_lines_order_id"), table_name="order_lines")
    op.drop_table("order_lines")
    op.drop_index(
        "uq_basket_lines_live",
        table_name="basket_lines",
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    op.drop_index(op.f("ix_basket_lines_user_id"), table_name="basket_lines")
    op.drop_table("basket_lines")
    op.drop_index(op.f("ix_order_contact_views_order_id"), table_name="order_contact_views")
    op.drop_table("order_contact_views")
    op.drop_table("order_statuses")
    old = ", ".join(f"'{c}'" for c in OLD)
    op.create_check_constraint("status", "orders", f"status IN ({old})")
