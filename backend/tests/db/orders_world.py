"""Marché orders to test against (the buyer's side, section 7a): a verified open store with a
product, buyers, and helpers that write the rows an order leaves behind (a finished order that frees
a new account, a missed delivery). People and stores are invented.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select

from app.models.commerce import Order, OrderEvent
from app.models.users import User
from tests.db.market_world import API, open_store

__all__ = ["API", "missed_order", "open_store", "order_body", "put_order", "unlock"]

DELIVERY = {
    "mode": "carrier",
    "governorate": "tunis",
    "city": "La Marsa",
    "address": "12 rue des Jasmins, résidence Les Pins",
    "recipient": "Amira Test",
}


def order_body(shop, product, options=None, quantity=1, **delivery) -> dict:
    """A request to place an order for one product of the shop (a complete choice by default)."""
    return {
        "store_profile_id": str(shop.profile.id),
        "lines": [
            {
                "product_id": str(product.id),
                "options": {"colour": "beige", "size_clothes": "m"} if options is None else options,
                "quantity": quantity,
            }
        ],
        "delivery": {**DELIVERY, **delivery},
        "consent": True,
        "commitment": True,
        "basket_line_ids": [],
    }


async def put_order(api, headers, body) -> dict:
    r = await api.post(f"{API}/me/orders/market", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def _phone_identifier(session, user_id: uuid.UUID) -> uuid.UUID:
    return await session.scalar(select(User.phone_identifier_id).where(User.id == user_id))


async def unlock(session, user_id: uuid.UUID, store) -> Order:
    """A finished order of the account (the buyer said received): it may now have several open
    orders. `store` is any shop with a profile and a user id."""
    order = Order(
        reference=f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=store.profile.id,
        seller_user_id=store.user_id,
        buyer_identifier_id=await _phone_identifier(session, user_id),
        buyer_user_id=user_id,
        buyer_confirmed_at=datetime.now(UTC),
        items=[],
        total=Decimal("10.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source="book",
        status="delivered",
        delivered_at=datetime.now(UTC),
        buyer_received_at=datetime.now(UTC),
    )
    session.add(order)
    await session.commit()
    return order


async def missed_order(
    session, user_id: uuid.UUID, store, status: str = "returned", contested: bool = False
) -> Order:
    """An order of the account that came back (returned, refused, not picked up)."""
    now = datetime.now(UTC)
    order = Order(
        reference=f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=store.profile.id,
        seller_user_id=store.user_id,
        buyer_identifier_id=await _phone_identifier(session, user_id),
        buyer_user_id=user_id,
        buyer_confirmed_at=now,
        items=[],
        total=Decimal("10.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source="market",
        status=status,
        closed_at=now,
    )
    session.add(order)
    await session.flush()
    session.add(OrderEvent(order_id=order.id, status=status, actor_user_id=store.user_id))
    if contested:
        session.add(
            OrderEvent(
                order_id=order.id,
                status=status,
                actor_user_id=user_id,
                note="contested by the buyer: the courier never called",
            )
        )
    await session.commit()
    return order
