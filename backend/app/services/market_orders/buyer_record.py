"""The buyer's record, in ONE function (build map ACC-2, on top of 7a's order record).

Counts over a buyer's orders in every store, as facts: never a mark, a score or a rank. Three
readers use it, so they can never disagree:
- a store inside a confirmed order (`StoreOrderService._buyer_record`): the buyer's OTHER orders
  (`exclude_order_id`), five of the numbers;
- the buyer herself (`GET /me/record`) and a store reading her profile inside a confirmed order
  (`GET /public/profiles/{nickname}?order_id=`): all her orders, every number.

The buyer is the same person when the order's phone identifier or its account is the same
(a book order has no account until she confirms).

Definitions (an order is read once, in one state):
- `placed`: every order she placed (any state);
- `confirmed`: the store accepted it (a Marché order's `confirmed_at`; a book order's buyer
  confirmation) -- the months are drawn from these;
- `in_progress`: confirmed and still moving (confirmed, shipped, or delivered and not finished);
- `finished`: delivered, she said "reçu" (or it became received by itself) and, for a Marché
  order, "how it went" is shown (both answers in, or the timer); a book order has no such step;
- `received`: she said "reçu" (or the timer did);
- `said_received_median_hours`: the median time between "livré" and HER OWN answer "reçu" (the
  timer's automatic answers do not count: they say nothing about her); None without any;
- `returned_or_refused`, `not_picked_up`: the parcel did not stay with her; `contested`: of the
  returned / refused / not picked up ones, those she answered (her words sit next to the fact);
- `good` / `problem`: orders whose "how it went" is shown and the store said yes / no.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import Float, and_, case, extract, func, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.commerce import Order, OrderContactView, OrderEvent
from app.services.market_orders.common import CONTEST_NOTE, MISSED

# The timer's answer for a buyer who said nothing (order_jobs.receive_unanswered).
AUTO_RECEIVED_NOTE = "received by itself"
STILL_MOVING = ("confirmed", "shipped", "delivered")


@dataclass
class BuyerFacts:
    placed: int = 0
    confirmed: int = 0
    in_progress: int = 0
    finished: int = 0
    received: int = 0
    said_received_median_hours: float | None = None
    returned_or_refused: int = 0
    not_picked_up: int = 0
    contested: int = 0
    good: int = 0
    problem: int = 0
    # Confirmed orders per month (Tunis time), the last `months` months, oldest first.
    by_month: list[tuple[str, int]] = field(default_factory=list)


def same_buyer(identifier_id: uuid.UUID, user_id: uuid.UUID | None):
    """SQL condition: an order of this buyer (her phone identifier, or her account)."""
    cond = Order.buyer_identifier_id == identifier_id
    return or_(cond, Order.buyer_user_id == user_id) if user_id is not None else cond


def _confirmed():
    """The store accepted the order (a book order: the buyer confirmed it on WhatsApp)."""
    return or_(
        and_(Order.source == "market", Order.confirmed_at.is_not(None)),
        and_(Order.source == "book", Order.buyer_confirmed_at.is_not(None)),
    )


def _finished():
    return and_(
        Order.status == "delivered",
        Order.buyer_received_at.is_not(None),
        or_(Order.source == "book", Order.outcome_shown_at.is_not(None)),
    )


def month_keys(now: datetime, months: int) -> list[str]:
    """The last `months` months as "YYYY-MM" (Tunis time), oldest first, this month last."""
    local = now.astimezone(TUNIS)
    year, month = local.year, local.month
    keys = []
    for _ in range(months):
        keys.append(f"{year:04d}-{month:02d}")
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    return keys[::-1]


async def buyer_facts(
    session: AsyncSession,
    *,
    identifier_id: uuid.UUID,
    user_id: uuid.UUID | None,
    exclude_order_id: uuid.UUID | None = None,
    months: int = 12,
    now: datetime | None = None,
) -> BuyerFacts:
    """The record of this buyer over her orders (all but `exclude_order_id`: the order a store is
    looking at). Two queries whatever the number of orders."""
    now = now or datetime.now(UTC)
    where = [same_buyer(identifier_id, user_id)]
    if exclude_order_id is not None:
        where.append(Order.id != exclude_order_id)
    contested = select(OrderEvent.order_id).where(OrderEvent.note.like(f"{CONTEST_NOTE}%"))
    automatic = select(OrderEvent.order_id).where(OrderEvent.note.like(f"{AUTO_RECEIVED_NOTE}%"))
    own_answer = and_(
        Order.buyer_received_at.is_not(None),
        Order.delivered_at.is_not(None),
        Order.buyer_received_at >= Order.delivered_at,
        Order.id.not_in(automatic),
    )
    seconds = extract("epoch", Order.buyer_received_at - Order.delivered_at)
    median = func.percentile_cont(literal(0.5, Float)).within_group(seconds).filter(own_answer)
    row = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(_confirmed()),
                func.count().filter(
                    and_(_confirmed(), Order.status.in_(STILL_MOVING), ~_finished())
                ),
                func.count().filter(_finished()),
                func.count().filter(Order.buyer_received_at.is_not(None)),
                func.count().filter(Order.status.in_(("returned", "refused"))),
                func.count().filter(Order.status == "not_picked_up"),
                func.count().filter(and_(Order.status.in_(MISSED), Order.id.in_(contested))),
                func.count().filter(
                    and_(Order.store_went_well.is_(True), Order.outcome_shown_at.is_not(None))
                ),
                func.count().filter(
                    and_(Order.store_went_well.is_(False), Order.outcome_shown_at.is_not(None))
                ),
                median,
            ).where(*where)
        )
    ).one()
    keys = month_keys(now, months)
    counts = dict.fromkeys(keys, 0)
    if months > 0:
        confirmed_at = case(
            (Order.source == "market", Order.confirmed_at), else_=Order.buyer_confirmed_at
        )
        first = datetime.fromisoformat(f"{keys[0]}-01T00:00:00").replace(tzinfo=TUNIS)
        for at in await session.scalars(
            select(confirmed_at).where(*where, _confirmed(), confirmed_at >= first)
        ):
            key = at.astimezone(TUNIS).strftime("%Y-%m")
            if key in counts:
                counts[key] += 1
    seconds_median = row[10]
    return BuyerFacts(
        placed=row[0],
        confirmed=row[1],
        in_progress=row[2],
        finished=row[3],
        received=row[4],
        said_received_median_hours=round(float(seconds_median) / 3600, 1)
        if seconds_median is not None
        else None,
        returned_or_refused=row[5],
        not_picked_up=row[6],
        contested=row[7],
        good=row[8],
        problem=row[9],
        by_month=list(counts.items()),
    )


# ---------- the log: every display of the buyer's record is written for her ----------


async def log_record_view(
    session: AsyncSession,
    *,
    order_id: uuid.UUID,
    viewer_user_id: uuid.UUID,
    within_minutes: int = 0,
) -> bool:
    """Writes one display of her record (`order_contact_views`, field `record`): the buyer sees who
    looked, for which order, when. Reading it again within `within_minutes` is the same display
    (0 = every read is logged). Returns whether a line was written."""
    if within_minutes > 0:
        recent = await session.scalar(
            select(OrderContactView.id)
            .where(
                OrderContactView.order_id == order_id,
                OrderContactView.viewer_user_id == viewer_user_id,
                OrderContactView.field == "record",
                OrderContactView.created_at >= func.now() - timedelta(minutes=within_minutes),
            )
            .limit(1)
        )
        if recent is not None:
            return False
    session.add(OrderContactView(order_id=order_id, viewer_user_id=viewer_user_id, field="record"))
    await session.flush()
    return True
