"""How an order moves (build map ORD-3), shared by the store's order book, the buyer's actions and
the timers: one table of allowed moves, one `move()` that sets the state, its date, the append-only
event, and gives a Marché order's stock back when the order ends without the parcel staying with the
buyer (cancelled, declined, returned, not picked up, refused at the door).

The states themselves are rows (`order_statuses`, with `open`); this file only says which move is
allowed. Adding a state = a row + its moves here.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models.catalogue import Product, ProductVariant
from app.models.commerce import Order, OrderEvent, OrderLine
from app.services.catalogue.common import log_stock_crossing, stock_of
from app.services.settings import get_setting

TRANSITIONS: dict[str, set[str]] = {
    "pending_confirmation": {"confirmed", "cancelled", "declined"},
    # a pickup or the store's own delivery goes straight to delivered; a pickup can also be left
    "confirmed": {"shipped", "cancelled", "delivered", "not_picked_up"},
    "shipped": {"delivered", "refused", "returned"},
    "delivered": {"returned"},
}
# The parcel did not stay with the buyer: a Marché order's stock goes back on sale.
STOCK_BACK = {"cancelled", "declined", "returned", "not_picked_up", "refused"}
CLOSED = {"refused", "returned", "cancelled", "declined", "not_picked_up"}


def can_move(status: str, to: str) -> bool:
    return to in TRANSITIONS.get(status, set())


async def move(
    session: AsyncSession,
    order: Order,
    to: str,
    *,
    actor_user_id: uuid.UUID | None,
    note: str | None = None,
    now: datetime | None = None,
) -> Order:
    """Moves the order (`invalid_transition` when not allowed), stamps its date, writes the event,
    gives the stock back when the parcel did not stay with the buyer. The caller commits."""
    if not can_move(order.status, to):
        raise AppError(f"can't go from {order.status} to {to}", code="invalid_transition")
    now = now or datetime.now(UTC)
    order.status = to
    if to == "confirmed":
        order.confirmed_at = order.confirmed_at or now
    elif to == "shipped":
        order.shipped_at = order.shipped_at or now
    elif to == "delivered":
        order.delivered_at = order.delivered_at or now
        if order.source == "market" and order.access_until is None:
            # the store sees the buyer's contact until N days after delivery (ORD-6)
            days = int(await get_setting(session, "order_contact_access_days"))
            order.access_until = order.delivered_at + timedelta(days=days)
    elif to == "cancelled":
        order.cancelled_at = order.cancelled_at or now
    if to in CLOSED:
        order.closed_at = order.closed_at or now
    session.add(OrderEvent(order_id=order.id, status=to, actor_user_id=actor_user_id, note=note))
    if to in STOCK_BACK and order.source == "market":
        await give_stock_back(session, order, now)
    await session.flush()
    return order


async def give_stock_back(session: AsyncSession, order: Order, now: datetime) -> None:
    """Each line's quantity goes back to its variant once (`stock_returned_at`)."""
    lines = (
        await session.scalars(
            select(OrderLine).where(
                OrderLine.order_id == order.id, OrderLine.stock_returned_at.is_(None)
            )
        )
    ).all()
    for line in lines:
        line.stock_returned_at = now
        if line.variant_id is None:
            continue
        variant = await session.get(ProductVariant, line.variant_id, with_for_update=True)
        product = await session.get(Product, line.product_id)
        if variant is None or variant.removed_at is not None or product is None:
            continue
        old = variant.stock
        variant.stock = old + line.quantity
        await session.flush()
        _, total = await stock_of(session, product.id)
        log_stock_crossing(session, product, dict(variant.options or {}), old, variant.stock, total)


def maybe_reveal(order: Order, now: datetime | None = None) -> bool:
    """How it went (REV-2): the buyer's "comme sur la photo ?" and the store's "tout s'est bien
    passé ?" show together, never one before the other (no answer in revenge). The 7-day job fills
    the missing side with "went well" (`went_well_auto`) and then reveals."""
    if (
        order.outcome_shown_at is None
        and order.as_pictured is not None
        and order.store_went_well is not None
    ):
        order.outcome_shown_at = now or datetime.now(UTC)
        return True
    return False
