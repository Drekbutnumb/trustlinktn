"""What the Marché shows: the one rule of "public product", in one place.

A product is public when it is `published`, not removed, and its store is verified now (a current
ownership period) and open or paused (`store_details.status`: `open` or `paused`). Everything on the
Marché (the list, the search, the product page, its comments and alerts, a product shared in a
post) reads through this rule, so a closed store or a lapsed verification takes its products off
everywhere at once. A paused store stays listed, its products with it, but cannot be ordered from
(`409 store_paused` in the basket and the checkout, `orderable: false` on the card and the window:
`services/store_settings/common.py`).
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import String, and_, case, cast, func, or_, select
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.catalogue import Product
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User

# The stores the Marché lists: open ones and paused ones (a closed store or one still in
# preparation is not).
LISTED_STATUSES = ("open", "paused")


def public_clause():
    """SQL condition: the product is shown on the Marché."""
    verified = select(OwnershipPeriod.profile_id).where(
        OwnershipPeriod.ended_at.is_(None), OwnershipPeriod.valid_until > func.now()
    )
    listed_stores = select(StoreDetails.profile_id).where(StoreDetails.status.in_(LISTED_STATUSES))
    return and_(
        Product.status == "published",
        Product.removed_at.is_(None),
        Product.profile_id.in_(verified),
        Product.profile_id.in_(listed_stores),
    )


def price_now():
    """SQL expression: what the product costs now (the promotion price while it lasts)."""
    promo_live = and_(
        Product.promo_price.is_not(None),
        or_(Product.promo_ends_at.is_(None), Product.promo_ends_at > func.now()),
    )
    return case((promo_live, Product.promo_price), else_=Product.price)


def has_hashtag(key: str):
    """SQL condition: the product carries this hashtag key (uses the GIN index on `hashtags`)."""
    return Product.hashtags.op("@>")(cast([key], ARRAY(String(40))))


def has_any_hashtag(keys: list[str]):
    """SQL condition: the product carries at least one of these hashtag keys."""
    return Product.hashtags.op("&&")(cast(keys, ARRAY(String(40))))


def promo_is_live(product: Product, now: datetime | None = None) -> bool:
    now = now or datetime.now(UTC)
    return product.promo_price is not None and (
        product.promo_ends_at is None or product.promo_ends_at > now
    )


async def get_public_product(
    session: AsyncSession, product_id: uuid.UUID, *, lock: bool = False
) -> Product:
    """The product when the Marché shows it, else `404 product_not_found` (a draft, a paused or
    removed product, a store that is not open: nothing says which)."""
    stmt = select(Product).where(Product.id == product_id, public_clause())
    if lock:
        stmt = stmt.with_for_update(of=Product)
    product = await session.scalar(stmt)
    if product is None:
        raise NotFoundError("product not found", code="product_not_found")
    return product


async def owns_store(session: AsyncSession, user: User | None, profile_id: uuid.UUID) -> bool:
    """The user owns this store now (a current ownership period)."""
    if user is None:
        return False
    return (
        await session.scalar(
            select(OwnershipPeriod.id)
            .where(
                OwnershipPeriod.profile_id == profile_id,
                OwnershipPeriod.user_id == user.id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > func.now(),
            )
            .limit(1)
        )
        is not None
    )
