"""The store's Monday summary (`store.weekly_summary`, build map ACC-8).

Every Monday at `store_weekly_summary_hour` (Tunis time) the owner of every open or paused store
that kept `weekly_summary` on gets one notification about the week that just ended (Monday to
Sunday, Tunis days). Numbers and ids only (the app words it, facts only):
- `week_start`: the Monday of the week summarised, `YYYY-MM-DD`;
- `orders` / `orders_before`: orders placed that week and the week before;
- `returned`: parcels that came back that week (returned by the carrier, or refused at the door,
  as the delivery board counts them), and `returned_top_governorate`: the governorate most of them
  were sent to (a code; null when none came back);
- `best_product_id`: the product most units were sold of (orders that came back, were declined or
  cancelled do not count; null when nothing was sold);
- `answer_hours_avg`: the average wait of a buyer's message before the store's next one, in
  hours (null when no buyer wrote and was answered that week);
- `cash_waiting`: what carriers still owe the store for delivered parcels paid at the door, three
  decimals as text (not a count of the week: where it stands now).

Sent only when one of orders, orders_before, returned or cash_waiting is above 0 (a store with
nothing to say gets no message); once per store and week; through the store group `orders` of
`preferences/data/notification_groups.json`, so the owner switches it where she switches the orders.
"""

import uuid
from collections import defaultdict
from datetime import datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import CodeNameOut
from app.api.v1.store_today_schemas import WeeklyProductOut, WeeklySummaryPreviewOut
from app.core.tz import TUNIS
from app.models.catalogue import Product
from app.models.commerce import Order, OrderLine
from app.models.images import Notification
from app.models.messaging import Conversation, ConversationMessage
from app.models.ownership import OwnershipPeriod
from app.models.stores import Governorate, StoreDetails
from app.models.users import User
from app.services.conversations.reply_time import waits
from app.services.inbox import notify_user
from app.services.my_store import require_my_verified_store
from app.services.order_flow import CLOSED
from app.services.settings import get_setting
from app.services.store_board.common import BACK_STATUSES, cash_waiting_sql
from app.services.store_page.common import code_name

KIND = "store.weekly_summary"
SUMMARISED = ("open", "paused")  # a closed store or one in preparation gets none
THREE = Decimal("0.001")


def week_before(now: datetime) -> tuple[datetime, datetime]:
    """The last whole Monday-to-Sunday week before `now` (Tunis time): [start, end)."""
    today = now.astimezone(TUNIS).date()
    monday = today - timedelta(days=today.weekday())
    return (
        datetime.combine(monday - timedelta(days=7), time.min, tzinfo=TUNIS),
        datetime.combine(monday, time.min, tzinfo=TUNIS),
    )


async def numbers(
    session: AsyncSession, profile_ids: list[uuid.UUID], start: datetime, end: datetime
) -> dict[uuid.UUID, dict]:
    """The summary's numbers of each store for the week [start, end) (zeros and nulls included)."""
    out: dict[uuid.UUID, dict] = {
        pid: {
            "orders": 0,
            "orders_before": 0,
            "returned": 0,
            "returned_top_governorate": None,
            "best_product_id": None,
            "answer_hours_avg": None,
            "cash_waiting": "0.000",
        }
        for pid in profile_ids
    }
    if not profile_ids:
        return out
    before = start - timedelta(days=7)
    placed = await session.execute(
        select(
            Order.store_profile_id,
            func.count().filter(Order.created_at >= start, Order.created_at < end),
            func.count().filter(Order.created_at >= before, Order.created_at < start),
        )
        .where(
            Order.store_profile_id.in_(profile_ids),
            Order.created_at >= before,
            Order.created_at < end,
        )
        .group_by(Order.store_profile_id)
    )
    for pid, this, previous in placed:
        out[pid]["orders"], out[pid]["orders_before"] = this, previous

    back = await session.execute(
        select(Order.store_profile_id, Order.governorate_code, func.count())
        .where(
            Order.store_profile_id.in_(profile_ids),
            Order.status.in_(BACK_STATUSES),
            Order.closed_at >= start,
            Order.closed_at < end,
        )
        .group_by(Order.store_profile_id, Order.governorate_code)
    )
    places: dict[uuid.UUID, dict[str, int]] = defaultdict(dict)
    for pid, governorate, n in back:
        out[pid]["returned"] += n
        if governorate:
            places[pid][governorate] = n
    for pid, counts in places.items():  # the most returns; a tie goes to the first code
        out[pid]["returned_top_governorate"] = min(counts, key=lambda c: (-counts[c], c))

    sold = await session.execute(
        select(Order.store_profile_id, OrderLine.product_id, func.sum(OrderLine.quantity))
        .join(Order, Order.id == OrderLine.order_id)
        .where(
            Order.store_profile_id.in_(profile_ids),
            Order.source == "market",
            Order.created_at >= start,
            Order.created_at < end,
            ~Order.status.in_(sorted(CLOSED)),
        )
        .group_by(Order.store_profile_id, OrderLine.product_id)
    )
    units: dict[uuid.UUID, dict[uuid.UUID, int]] = defaultdict(dict)
    for pid, product_id, n in sold:
        units[pid][product_id] = int(n)
    for pid, counts in units.items():  # the most units; a tie goes to the smallest id
        out[pid]["best_product_id"] = str(min(counts, key=lambda p: (-counts[p], p)))

    rows = (
        await session.execute(
            select(
                Conversation.store_profile_id,
                ConversationMessage.conversation_id,
                ConversationMessage.side,
                ConversationMessage.created_at,
            )
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .where(
                Conversation.store_profile_id.in_(profile_ids),
                ConversationMessage.created_at >= start,
                ConversationMessage.created_at < end,
                ConversationMessage.removed_at.is_(None),
            )
            .order_by(
                ConversationMessage.conversation_id,
                ConversationMessage.created_at,
                ConversationMessage.id,
            )
        )
    ).all()
    by_store: dict[uuid.UUID, list] = defaultdict(list)
    for pid, conversation_id, side, at in rows:
        by_store[pid].append((conversation_id, side, at))
    for pid, messages in by_store.items():
        samples = waits(messages)
        if samples:
            hours = sum(w.total_seconds() for w in samples) / len(samples) / 3600
            out[pid]["answer_hours_avg"] = round(hours, 2)

    owed = await session.execute(
        select(Order.store_profile_id, func.sum(Order.total))
        .where(Order.store_profile_id.in_(profile_ids), cash_waiting_sql())  # as the board says
        .group_by(Order.store_profile_id)
    )
    for pid, total in owed:
        out[pid]["cash_waiting"] = f"{Decimal(total).quantize(THREE)}"
    return out


async def run_weekly_summary(
    session: AsyncSession, *, now: datetime | None = None, force: bool = False
) -> int:
    """Tells the owners their summary (no commit). Only on Monday at `store_weekly_summary_hour`
    Tunis time unless `force`. Returns how many summaries were written."""
    local = (now or datetime.now(TUNIS)).astimezone(TUNIS)
    if not force and (
        local.weekday() != 0
        or local.hour != int(await get_setting(session, "store_weekly_summary_hour"))
    ):
        return 0
    start, _ = week_before(local)
    week = start.date().isoformat()
    owners = (
        await session.execute(
            select(StoreDetails.profile_id, OwnershipPeriod.user_id)
            .join(OwnershipPeriod, OwnershipPeriod.profile_id == StoreDetails.profile_id)
            .where(
                StoreDetails.status.in_(SUMMARISED),
                StoreDetails.weekly_summary.is_(True),
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > func.now(),
            )
            .order_by(StoreDetails.profile_id, OwnershipPeriod.started_at.desc())
        )
    ).all()
    stores: dict[uuid.UUID, uuid.UUID] = {}
    for profile_id, user_id in owners:  # the newest period's owner, one per store
        stores.setdefault(profile_id, user_id)
    figures = await numbers(session, list(stores), *week_before(local))
    told = 0
    for profile_id, user_id in stores.items():
        mine = figures[profile_id]
        if not (
            mine["orders"]
            or mine["orders_before"]
            or mine["returned"]
            or Decimal(mine["cash_waiting"]) > 0
        ):
            continue
        already = await session.scalar(
            select(
                exists().where(
                    Notification.user_id == user_id,
                    Notification.kind == KIND,
                    Notification.payload["week_start"].as_string() == week,
                    Notification.payload["profile_id"].as_string() == str(profile_id),
                )
            )
        )
        if already:
            continue
        await notify_user(
            session,
            user_id,
            KIND,
            {"profile_id": str(profile_id), "week_start": week, **mine},
        )
        told += 1
    await session.flush()
    return told


def next_summary_at(now: datetime, hour: int) -> datetime:
    """The next Monday at `hour`, Tunis time (today when it is Monday before that hour)."""
    local = now.astimezone(TUNIS)
    monday = local.date() - timedelta(days=local.weekday())
    at = datetime.combine(monday, time(hour), tzinfo=TUNIS)
    return at if at > local else at + timedelta(days=7)


async def preview(
    session: AsyncSession, user: User, now: datetime | None = None
) -> WeeklySummaryPreviewOut:
    """'Ce que vous recevrez lundi à 9 h' (Réglages; holes 2026-10-16): the summary as the job
    would write it now, with the numbers of the last whole week, and the names the page needs.
    Reads only. `404 no_store`, `403 store_not_verified`."""
    ref = await require_my_verified_store(session, user)
    pid = ref.profile.id
    local = (now or datetime.now(TUNIS)).astimezone(TUNIS)
    start, end = week_before(local)
    mine = (await numbers(session, [pid], start, end))[pid]
    details = await session.get(StoreDetails, pid)
    governorate = None
    if mine["returned_top_governorate"]:
        row = await session.get(Governorate, mine["returned_top_governorate"])
        if row is not None:
            governorate = CodeNameOut.model_validate(code_name(row))
    best = None
    if mine["best_product_id"]:
        product = await session.get(Product, uuid.UUID(mine["best_product_id"]))
        if product is not None:
            best = WeeklyProductOut(id=product.id, name=product.name)
    cash = Decimal(mine["cash_waiting"])
    return WeeklySummaryPreviewOut(
        on=True if details is None else bool(details.weekly_summary),
        next_at=next_summary_at(
            local, int(await get_setting(session, "store_weekly_summary_hour"))
        ),
        week_start=start.date(),
        week_end=(end - timedelta(days=1)).date(),
        would_send=bool(mine["orders"] or mine["orders_before"] or mine["returned"] or cash > 0),
        orders=mine["orders"],
        orders_before=mine["orders_before"],
        returned=mine["returned"],
        returned_top_governorate=governorate,
        best_product=best,
        answer_hours_avg=mine["answer_hours_avg"],
        cash_waiting=cash,
    )
