"""Data for the tests of section 9c, part B (the category bench and the fold of old product views):
open verified stores with invented names, finished Marché orders with a known delivery time and
"comme sur la photo" answer, a conversation whose store reply took a known time, and views written
as the recorder leaves them. People and stores are invented."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.models.catalogue import ProductView
from app.models.messaging import Conversation, ConversationMessage
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, code, open_store, relax_limits
from tests.db.store_page_world import finished_order

__all__ = [
    "API",
    "BENCH",
    "Sale",
    "bench_store",
    "buyer",
    "code",
    "get_bench",
    "open_store",
    "relax_limits",
    "row_of",
    "set_status",
    "unverify",
    "views_on",
]

BENCH = f"{API}/me/store/market/bench"


@dataclass
class Sale:
    """One finished Marché order of a store: days from placed to delivered, the buyer's answer to
    "comme sur la photo ?" (shown on both sides, or None: no answer), minutes the store took to
    answer the buyer's first message (None: no conversation), and days since the buyer received."""

    days: float = 2.0
    answer: bool | None = None
    wait: int | None = None
    ago: float = 10
    shown: bool = True
    fields: dict | None = None


async def bench_store(
    session,
    signup,
    verified_stores,
    buyer_id: uuid.UUID,
    name: str,
    sales: list[Sale],
    *,
    category: str = "fashion",
    status: str = "open",
    products: int = 1,
) -> Shop:
    """An open verified store with `products` published products in `category` and one finished
    order per sale (each with its conversation when it has a wait)."""
    shop = await open_store(session, signup, verified_stores, name=name, status=status)
    made = [
        await make_product(
            session,
            shop.profile.id,
            shop.user_id,
            name=f"{name} article {i}",
            category=category,
            type_code=None,
            axes=(),
            hashtags=[],
        )
        for i in range(max(products, 0))
    ]
    now = datetime.now(UTC)
    for sale in sales:
        delivered = now - timedelta(days=sale.ago, hours=1)
        order = await finished_order(
            session,
            shop,
            buyer_id,
            made[0] if made else None,
            received_ago=timedelta(days=sale.ago),
            as_pictured=sale.answer,
            shown=sale.shown and sale.answer is not None,
            store_went_well=True if sale.answer is not None else None,
            created_at=delivered - timedelta(days=sale.days),
            delivered_at=delivered,
            **(sale.fields or {}),
        )
        if sale.wait is not None:
            await talk(session, shop, buyer_id, order, sale.wait, delivered - timedelta(days=1))
    return shop


async def talk(session, shop: Shop, buyer_id, order, wait_minutes: int, at: datetime) -> None:
    """The conversation of an order: the buyer writes, the store answers `wait_minutes` later."""
    conversation = Conversation(
        kind_code="order",
        buyer_user_id=buyer_id,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        order_id=order.id,
        last_message_at=at + timedelta(minutes=wait_minutes),
    )
    session.add(conversation)
    await session.flush()
    session.add(
        ConversationMessage(
            conversation_id=conversation.id,
            author_user_id=buyer_id,
            side="buyer",
            body="Bonjour, vous livrez bien le jour dit ?",
            created_at=at,
        )
    )
    session.add(
        ConversationMessage(
            conversation_id=conversation.id,
            author_user_id=shop.user_id,
            side="store",
            body="Oui, c'est noté.",
            created_at=at + timedelta(minutes=wait_minutes),
        )
    )
    await session.commit()


async def unverify(session, shop: Shop) -> None:
    """The store's ownership ended: it is not verified any more."""
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == shop.profile.id)
        .values(ended_at=datetime.now(UTC))
    )
    await session.commit()


async def set_status(session, shop: Shop, status: str) -> None:
    await session.execute(
        update(StoreDetails).where(StoreDetails.profile_id == shop.profile.id).values(status=status)
    )
    await session.commit()


async def get_bench(api, shop: Shop) -> dict:
    r = await api.get(BENCH, headers=shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


def row_of(bench: dict, key: str) -> dict:
    return next(r for r in bench["rows"] if r["key"] == key)


async def views_on(
    session,
    product,
    day: datetime,
    keys: list[str],
    *,
    place: str = "market_feed",
    governorate: str | None = None,
    opened: int = 0,
) -> None:
    """One view of the product per key at `day`, the first `opened` of them opened its window."""
    for i, key in enumerate(keys):
        session.add(
            ProductView(
                product_id=product.id,
                store_profile_id=product.profile_id,
                viewer_key=key,
                place=place,
                governorate_code=governorate,
                opened=i < opened,
                created_at=day,
            )
        )
    await session.commit()
