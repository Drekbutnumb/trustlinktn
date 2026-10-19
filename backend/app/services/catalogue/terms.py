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

OWN, PICKUP = "own", "pickup"
DEFAULT_DELAY = "h24"


def modes_for(store_modes: Iterable[str], products: Sequence[Product]) -> list[str]:
    out = []
    for mode in store_modes:
        if mode == OWN and any(p.own_delivery is False for p in products):
            continue
        if mode == PICKUP and any(p.shop_pickup is False for p in products):
            continue
        out.append(mode)
    return out


def resolve_mode(product_says: bool | None, store_has: bool) -> bool:
    return store_has and product_says is not False


def preparation_of(row: Any) -> MarketPreparationOut:
    return MarketPreparationOut(
        code=row.code,
        hours=row.hours,
        name=Labels(fr=row.name_fr, ar=row.name_ar, en=row.name_en),
    )


async def terms_of(
    session: AsyncSession, products: Sequence[Product]
) -> dict[uuid.UUID, MarketTermsOut]:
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
