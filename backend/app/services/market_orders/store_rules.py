from datetime import datetime, timedelta

from sqlalchemy import ColumnElement, and_, func, or_

from app.models.commerce import Order
from app.services.order_flow import CLOSED

CARRIER, OWN, PICKUP = "carrier", "own", "pickup"
OPEN_STATES = ("pending_confirmation", "confirmed", "shipped", "delivered")
NO_DATA = ("pending_confirmation", "cancelled", "declined")


def mode_of(order: Order) -> str:
    return order.delivery_mode_code or CARRIER


def waits_for_answer(order: Order) -> bool:
    return (
        order.source == "market"
        and order.status == "delivered"
        and order.buyer_received_at is not None
        and order.store_went_well is None
    )


def next_action(order: Order) -> str | None:
    mode = mode_of(order)
    if order.source == "market" and order.status == "pending_confirmation":
        return "confirm"
    if order.status == "confirmed":
        return "ship" if mode == CARRIER else "hand_over"
    if order.status == "shipped" and mode == OWN:
        return "hand_over"
    if waits_for_answer(order):
        return "answer_how_it_went"
    return None


def pickup_hold_over(order: Order, now: datetime, hold_days: int) -> bool:
    return order.confirmed_at is not None and now >= order.confirmed_at + timedelta(days=hold_days)


def actions(order: Order, now: datetime, hold_days: int) -> list[str]:
    market, mode, status = order.source == "market", mode_of(order), order.status
    out: list[str] = []
    if market and status == "pending_confirmation":
        out += ["confirm", "decline"]
    elif status == "confirmed":
        if mode != PICKUP:
            out.append("ship")
        if not market or mode in (OWN, PICKUP):
            out.append("delivered")
        if market and mode == PICKUP and pickup_hold_over(order, now, hold_days):
            out.append("not_picked_up")
        out.append("cancel")
    elif status == "shipped":
        out += ["delivered", "returned", "refused"]
    elif status == "delivered":
        out.append("returned")
        if waits_for_answer(order):
            out.append("went_well")
    return out


def confirm_deadline(order: Order, confirm_hours: int) -> datetime | None:
    if order.source == "market" and order.status == "pending_confirmation":
        return order.created_at + timedelta(hours=confirm_hours)
    return None


def access_deadline(order: Order, access_days: int) -> datetime | None:
    if order.access_until is not None:
        return order.access_until
    base = order.delivered_at or order.closed_at
    return base + timedelta(days=access_days) if base else None


def data_open(order: Order, now: datetime, access_days: int) -> bool:
    confirmed = (
        order.confirmed_at is not None
        if order.source == "market"
        else order.buyer_confirmed_at is not None
    )
    if not confirmed or order.status in NO_DATA:
        return False
    end = access_deadline(order, access_days)
    return end is None or now <= end


_MODE = func.coalesce(Order.delivery_mode_code, CARRIER)
_MARKET = Order.source == "market"

TO_DO: ColumnElement[bool] = or_(
    and_(_MARKET, Order.status == "pending_confirmation"),
    Order.status == "confirmed",
    and_(Order.status == "shipped", _MODE == OWN),
    and_(
        _MARKET,
        Order.status == "delivered",
        Order.buyer_received_at.is_not(None),
        Order.store_went_well.is_(None),
    ),
)
DONE: ColumnElement[bool] = or_(
    Order.status.in_(sorted(CLOSED)),
    and_(
        Order.status == "delivered",
        or_(Order.source == "book", Order.outcome_shown_at.is_not(None)),
    ),
)
ON_THE_WAY: ColumnElement[bool] = and_(Order.status.in_(OPEN_STATES), ~TO_DO, ~DONE)

TABS: dict[str, ColumnElement[bool] | None] = {
    "all": None,
    "to_do": TO_DO,
    "on_the_way": ON_THE_WAY,
    "done": DONE,
}
