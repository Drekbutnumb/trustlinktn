"""The timers of a Marché order (build map ORD-3, REV-2), run by the worker's cron.

Four rules, each a function that returns how many orders it moved; a state change goes through
`order_flow.move()` (dates, event, stock back on sale), the buyer and the store are told:
- not confirmed in time (`order_confirm_hours`): the order is cancelled, "not confirmed in time";
- delivered, no answer from the buyer after `order_auto_received_days`: it counts as received by
  itself (`buyer_received_at`, an event with a note);
- a pickup order still confirmed after `pickup_hold_days`: not picked up (a fact on the account; the
  buyer may contest it);
- `order_outcome_days` after "received": an unanswered side of "how it went" becomes "went well"
  (`went_well_auto`) and both show, unless the order has a claim (a problem exists: left to people).

Only Marché orders: the order book is confirmed by the buyer on WhatsApp and has no timers. Each
function can run twice: an order already moved is not picked again (rows are locked, skip-locked).

A fifth step (MSG-5, `conversations/closing.py`) closes the conversation of an order finished
(closed, or received) `conversation_close_days` ago: it stays readable. It covers order-book orders
too (they have a conversation when the buyer has an account).
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim
from app.models.commerce import Order, OrderEvent
from app.services.conversations.closing import close_conversations
from app.services.inbox import notify_user
from app.services.order_flow import maybe_reveal, move
from app.services.settings import get_setting


async def _tell_both(session: AsyncSession, order: Order, kind: str, **payload) -> None:
    body = {"order_id": str(order.id), **payload}
    await notify_user(session, order.buyer_user_id, kind, body)
    await notify_user(session, order.seller_user_id, kind, body)


async def cancel_unconfirmed(session: AsyncSession, now: datetime | None = None) -> int:
    """Placed orders the store did not confirm in time are cancelled (the stock goes back)."""
    now = now or datetime.now(UTC)
    hours = int(await get_setting(session, "order_confirm_hours"))
    orders = list(
        await session.scalars(
            select(Order)
            .where(
                Order.source == "market",
                Order.status == "pending_confirmation",
                Order.created_at <= now - timedelta(hours=hours),
            )
            .order_by(Order.created_at)
            .with_for_update(skip_locked=True)
        )
    )
    for order in orders:
        await move(
            session, order, "cancelled", actor_user_id=None, note="not confirmed in time", now=now
        )
        await _tell_both(session, order, "order.expired", reason="not_confirmed_in_time")
    return len(orders)


async def receive_unanswered(session: AsyncSession, now: datetime | None = None) -> int:
    """Delivered orders whose buyer said nothing (neither received nor not received) count as
    received after `order_auto_received_days`."""
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "order_auto_received_days"))
    orders = list(
        await session.scalars(
            select(Order)
            .where(
                Order.source == "market",
                Order.status == "delivered",
                Order.buyer_received_at.is_(None),
                Order.buyer_not_received_at.is_(None),
                Order.delivered_at <= now - timedelta(days=days),
            )
            .order_by(Order.delivered_at)
            .with_for_update(skip_locked=True)
        )
    )
    for order in orders:
        order.buyer_received_at = now
        session.add(
            OrderEvent(
                order_id=order.id,
                status=order.status,
                actor_user_id=None,
                note=f"received by itself, no answer after {days} days",
            )
        )
        await _tell_both(session, order, "order.auto_received")
    await session.flush()
    return len(orders)


async def release_pickups(session: AsyncSession, now: datetime | None = None) -> int:
    """Pickup orders nobody came for are closed as "not picked up" (the stock goes back)."""
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "pickup_hold_days"))
    window = int(await get_setting(session, "order_contact_access_days"))
    orders = list(
        await session.scalars(
            select(Order)
            .where(
                Order.source == "market",
                Order.status == "confirmed",
                Order.delivery_mode_code == "pickup",
                Order.confirmed_at <= now - timedelta(days=days),
            )
            .order_by(Order.confirmed_at)
            .with_for_update(skip_locked=True)
        )
    )
    for order in orders:
        await move(
            session,
            order,
            "not_picked_up",
            actor_user_id=None,
            note=f"not picked up after {days} days",
            now=now,
        )
        order.access_until = order.access_until or now + timedelta(days=window)
        await _tell_both(session, order, "order.not_picked_up", auto=True)
    return len(orders)


async def show_outcomes(session: AsyncSession, now: datetime | None = None) -> int:
    """`order_outcome_days` after "received": the side that did not answer "how it went" counts as
    "went well" and both answers show (`maybe_reveal`). An order with a claim is left alone."""
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "order_outcome_days"))
    orders = list(
        await session.scalars(
            select(Order)
            .where(
                Order.source == "market",
                Order.status == "delivered",
                Order.outcome_shown_at.is_(None),
                Order.buyer_received_at <= now - timedelta(days=days),
                ~exists().where(Claim.order_id == Order.id),
            )
            .order_by(Order.buyer_received_at)
            .with_for_update(skip_locked=True)
        )
    )
    for order in orders:
        if order.as_pictured is None:
            order.as_pictured, order.as_pictured_at = True, now
        if order.store_went_well is None:
            order.store_went_well, order.store_answered_at = True, now
        order.went_well_auto = True
        maybe_reveal(order, now)
        await _tell_both(session, order, "order.outcome_shown", auto=True)
    await session.flush()
    return len(orders)


async def run_order_timers(session: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    """The four rules in the order an order lives them (the worker's cron calls this every few
    minutes). Returns how many orders each one moved."""
    now = now or datetime.now(UTC)
    return {
        "cancelled": await cancel_unconfirmed(session, now),
        "received": await receive_unanswered(session, now),
        "not_picked_up": await release_pickups(session, now),
        "outcomes": await show_outcomes(session, now),
        "conversations": await close_conversations(session, now),
    }
