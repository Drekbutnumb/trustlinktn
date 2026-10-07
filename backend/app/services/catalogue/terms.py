"""A product's delivery terms as a reader sees them (section 9c, the product window's
"Livraison"): the preparation delay, free delivery, exchange, and the store's own delivery and
pick-up for this product.

The two modes are resolved against the store: a product says `null` (as the store), `true` (this
product too: only possible while the store has the mode) or `false` (not for this product). A reader
is told `true` only when the store has the mode now and the product does not say no. The checkout
offers a delivery mode by the same rule (`modes_for` below).
"""

import uuid
from collections.abc import Iterable, Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_card_schemas import MarketPreparationOut, MarketTermsOut
from app.api.v1.my_store_schemas import Labels
from app.models.catalogue import PreparationDelay, Product
from app.models.stores import StoreDelivery
from app.services.catalogue.lookups import lookup_rows
from app.services.settings import get_setting

OWN, PICKUP = "own", "pickup"  # the delivery modes a product can say no to
DEFAULT_DELAY = "h24"  # the column default of `products.preparation_code`


def modes_for(store_modes: Iterable[str], products: Sequence[Product]) -> list[str]:
    """The store's delivery modes that every one of these products allows: `own` goes unless a
    product says `own_delivery: false`, `pickup` unless one says `shop_pickup: false`."""
    out = []
    for mode in store_modes:
        if mode == OWN and any(p.own_delivery is False for p in products):
            continue
        if mode == PICKUP and any(p.shop_pickup is False for p in products):
            continue
        out.append(mode)
    return out


def resolve_mode(product_says: bool | None, store_has: bool) -> bool:
    """One product's answer for one mode: the store has it and the product does not say no."""
    return store_has and product_says is not False


def preparation_of(row: Any) -> MarketPreparationOut:
    """A preparation delay as a reader sees it (`row`: a `PreparationDelay`, or its plain row from
    `lookups.lookup_rows`)."""
    return MarketPreparationOut(
        code=row.code,
        hours=row.hours,
        name=Labels(fr=row.name_fr, ar=row.name_ar, en=row.name_en),
    )


async def terms_of(
    session: AsyncSession, products: Sequence[Product]
) -> dict[uuid.UUID, MarketTermsOut]:
    """The terms of each product: a fixed number of queries for any number of products."""
    if not products:
        return {}
    delays = {d.code: d for d in await lookup_rows(session, PreparationDelay)}
    store_ids = list({p.profile_id for p in products})
    modes = {
        pid: list(codes or [])
        for pid, codes in (
            await session.execute(
                select(StoreDelivery.profile_id, StoreDelivery.mode_codes).where(
                    StoreDelivery.profile_id.in_(store_ids)
                )
            )
        ).all()
    }
    days = int(await get_setting(session, "product_exchange_days"))
    out: dict[uuid.UUID, MarketTermsOut] = {}
    for p in products:
        delay = delays.get(p.preparation_code) or delays[DEFAULT_DELAY]
        has = modes.get(p.profile_id, [])
        out[p.id] = MarketTermsOut(
            preparation=preparation_of(delay),
            free_delivery=p.free_delivery,
            exchange=p.exchange,
            exchange_days=days,
            own_delivery=resolve_mode(p.own_delivery, OWN in has),
            shop_pickup=resolve_mode(p.shop_pickup, PICKUP in has),
        )
    return out
