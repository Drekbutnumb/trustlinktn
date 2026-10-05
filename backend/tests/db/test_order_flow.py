"""How an order moves (ORD-3): the allowed moves, the dates, the events, and a Marché order's stock
that goes back on sale when the parcel does not stay with the buyer (once)."""

import uuid

import pytest
from sqlalchemy import select

from app.core.errors import AppError
from app.models.catalogue import ProductVariant
from app.models.commerce import Order, OrderEvent, OrderLine
from app.models.identity import Identifier
from app.services.order_flow import can_move, move
from tests.db.catalogue_factory import make_product

pytestmark = pytest.mark.integration


async def _market_order(session, signup, verified_stores):
    _, user_id = await signup("+21622000711")
    uid = uuid.UUID(user_id)
    store = await verified_stores.add(uid)
    product = await make_product(session, store.id, uid, stock={("beige", "m"): 1}, commit=False)
    variant = await session.scalar(
        select(ProductVariant).where(ProductVariant.product_id == product.id)
    )
    buyer_ident = await session.scalar(select(Identifier).limit(1))
    order = Order(
        reference=f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=store.id,
        seller_user_id=uid,
        buyer_identifier_id=buyer_ident.id,
        items=[],
        total=89,
        confirm_token=uuid.uuid4().hex,
        source="market",
    )
    session.add(order)
    await session.flush()
    variant.stock = 0  # the order took the last one
    session.add(
        OrderLine(
            order_id=order.id,
            product_id=product.id,
            variant_id=variant.id,
            options=variant.options,
            name=product.name,
            unit_price=89,
            quantity=1,
        )
    )
    await session.commit()
    return order, variant, uid


def test_the_moves():
    assert can_move("pending_confirmation", "declined")
    assert can_move("confirmed", "not_picked_up")
    assert not can_move("cancelled", "confirmed")
    assert not can_move("delivered", "cancelled")


async def test_a_cancelled_market_order_gives_its_stock_back_once(session, signup, verified_stores):
    order, variant, uid = await _market_order(session, signup, verified_stores)
    await move(session, order, "cancelled", actor_user_id=uid, note="the buyer cancelled")
    await session.commit()
    await session.refresh(variant)
    assert variant.stock == 1
    assert order.cancelled_at is not None and order.closed_at is not None
    events = (
        await session.scalars(select(OrderEvent.status).where(OrderEvent.order_id == order.id))
    ).all()
    assert events == ["cancelled"]
    with pytest.raises(AppError):
        await move(session, order, "confirmed", actor_user_id=uid)


async def test_a_delivered_order_keeps_its_stock_out(session, signup, verified_stores):
    order, variant, uid = await _market_order(session, signup, verified_stores)
    for step in ("confirmed", "shipped", "delivered"):
        await move(session, order, step, actor_user_id=uid)
    await session.commit()
    await session.refresh(variant)
    assert variant.stock == 0
    assert order.confirmed_at and order.shipped_at and order.delivered_at
    assert order.closed_at is None


async def test_delivery_opens_the_contact_window_for_a_market_order(
    session, signup, verified_stores
):
    order, _, uid = await _market_order(session, signup, verified_stores)
    for step in ("confirmed", "shipped", "delivered"):
        await move(session, order, step, actor_user_id=uid)
    await session.commit()
    assert order.access_until is not None
    assert (order.access_until - order.delivered_at).days == 14
