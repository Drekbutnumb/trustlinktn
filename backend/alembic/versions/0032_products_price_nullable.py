"""A draft product may have no price: `products.price` becomes nullable (the 0.001 placeholder that
stood for "no price yet" becomes null). Publishing still needs a price (service rule).

Downgrade: a product without a price gets the 0.001 placeholder back, then the column is NOT NULL.

Revision ID: 0032
Revises: 0031
Create Date: 2026-10-05 12:45:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0032"
down_revision: str | Sequence[str] | None = "0031"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(op.f("ck_products_promo_price"), "products", type_="check")
    op.drop_constraint(op.f("ck_products_price"), "products", type_="check")
    op.alter_column("products", "price", existing_type=sa.Numeric(10, 3), nullable=True)
    op.execute("UPDATE products SET price = NULL WHERE price = 0.001")
    op.create_check_constraint("price", "products", "price IS NULL OR price > 0")
    op.create_check_constraint(
        "promo_price",
        "products",
        "promo_price IS NULL OR (promo_price > 0 AND price IS NOT NULL AND promo_price < price)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_products_promo_price"), "products", type_="check")
    op.drop_constraint(op.f("ck_products_price"), "products", type_="check")
    op.execute("UPDATE products SET price = 0.001 WHERE price IS NULL")
    op.alter_column("products", "price", existing_type=sa.Numeric(10, 3), nullable=False)
    op.create_check_constraint("price", "products", "price > 0")
    op.create_check_constraint(
        "promo_price",
        "products",
        "promo_price IS NULL OR (promo_price > 0 AND promo_price < price)",
    )
