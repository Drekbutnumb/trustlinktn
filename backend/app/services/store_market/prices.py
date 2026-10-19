from decimal import Decimal
from statistics import median

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_market_schemas import ClosePriceOut, MarketPriceOut, MarketStoreRefOut
from app.models.catalogue import Product
from app.services.catalogue.cards import money
from app.services.my_store import MyStoreRef
from app.services.settings import get_setting
from app.services.store_market.close import CloseProduct, find_close
from app.services.store_market.common import int_setting, price_of


async def my_published_products(
    session: AsyncSession, ref: MyStoreRef, limit: int | None = None
) -> list[Product]:
    stmt = (
        select(Product)
        .where(
            Product.profile_id == ref.profile.id,
            Product.status == "published",
            Product.removed_at.is_(None),
            Product.price.is_not(None),
        )
        .order_by(Product.name, Product.id)
    )
    if limit is not None:
        stmt = stmt.limit(limit)
    return list(await session.scalars(stmt))


def middle(prices: list[Decimal]) -> Decimal | None:
    return money(median(prices)) if prices else None


def position_of(price: Decimal, mid: Decimal | None, around_percent: float):
    if mid is None or mid <= 0:
        return None
    gap = (price - mid) / mid * 100
    if gap < -Decimal(str(around_percent)):
        return "below"
    if gap > Decimal(str(around_percent)):
        return "above"
    return "around"


def close_out(c: CloseProduct) -> ClosePriceOut:
    return ClosePriceOut(
        product_id=c.product_id,
        name=c.name,
        store=MarketStoreRefOut(name=c.store_name, slug=c.store_slug),
        price=c.price,
    )


async def price_rows(
    session: AsyncSession, ref: MyStoreRef, products: list[Product]
) -> list[MarketPriceOut]:
    around = float(await get_setting(session, "store_market_around_percent"))
    close = await find_close(session, ref.profile.id, products)
    rows = []
    for p in products:
        found = close[p.id]
        price = price_of(p)
        assert price is not None
        mid = middle([c.price for c in found])
        rows.append(
            MarketPriceOut(
                product_id=p.id,
                name=p.name,
                price=price,
                close=[close_out(c) for c in found],
                median=mid,
                position=position_of(price, mid, around),
                n=len(found),
            )
        )
    return rows


async def prices(session: AsyncSession, ref: MyStoreRef) -> list[MarketPriceOut]:
    products = await my_published_products(
        session, ref, await int_setting(session, "store_market_products_max")
    )
    return await price_rows(session, ref, products)
