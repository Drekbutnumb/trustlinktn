"""The notice "the carrier still holds your cash" (`store.cash_waiting`, the switch "Le reversement
du livreur").

The rule is the delivery board's (store_board/common.py): a parcel's cash waits when it was
delivered, paid at the door, carried by a company and not ticked as paid back yet; it waits too
long after `cash_waiting_days` (the board shows that part as late). No money passes through the
site: the store ticks what its carrier paid back.

An hourly check writes, per verified store, one outbox row `store.cash_waiting` for the parcels
that crossed the delay and were never told (at most one row per store and Tunis day; the rows are
the memory, so an owner who switched the app channel off is not told again by e-mail the next
day). The row's handler counts what still waits of those parcels (one paid back meanwhile is left
out) and tells the owner: how many parcels, since how many days, the amount (facts only).
"""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.commerce import Order
from app.models.system import OutboxJob
from app.services.inbox import notify_user
from app.services.settings import get_setting
from app.services.store_board.common import cash_waiting_sql, since_delivered_sql
from app.services.store_notices.common import verified_owner

KIND = "store.cash_waiting"
ROW = "store.cash_waiting"  # the outbox row: the job and the memory of what was told
THREE = Decimal("0.001")


async def queue_cash_waiting(session: AsyncSession, *, now: datetime | None = None) -> int:
    """The hourly check: writes the rows of the stores with parcels newly late. How many rows."""
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "cash_waiting_days"))
    late = (
        await session.execute(
            select(Order.store_profile_id, Order.id)
            .where(cash_waiting_sql(), since_delivered_sql() < now - timedelta(days=days))
            .order_by(Order.store_profile_id, since_delivered_sql(), Order.id)
        )
    ).all()
    by_store: dict[uuid.UUID, list[str]] = {}
    for profile_id, order_id in late:
        by_store.setdefault(profile_id, []).append(str(order_id))
    if not by_store:
        return 0
    day = now.astimezone(TUNIS).date().isoformat()
    told: dict[str, set[str]] = {}
    told_today: set[str] = set()
    memory = await session.scalars(
        select(OutboxJob.payload).where(
            OutboxJob.job_type == ROW,
            OutboxJob.payload["profile_id"].astext.in_([str(p) for p in by_store]),
        )
    )
    for payload in memory:
        store = str(payload.get("profile_id"))
        told.setdefault(store, set()).update(str(i) for i in payload.get("order_ids") or [])
        if payload.get("day") == day:
            told_today.add(store)
    written = 0
    for profile_id, order_ids in by_store.items():
        store = str(profile_id)
        fresh = [i for i in order_ids if i not in told.get(store, set())]
        if not fresh or store in told_today:
            continue
        owner = await verified_owner(session, profile_id, now)
        if owner is None:
            continue
        session.add(
            OutboxJob(
                job_type=ROW,
                payload={
                    "user_id": str(owner),
                    "profile_id": store,
                    "order_ids": fresh,
                    "day": day,
                },
            )
        )
        written += 1
    await session.flush()
    return written


async def notify_cash_waiting(
    session: AsyncSession,
    user_id: uuid.UUID,
    profile_id: uuid.UUID,
    order_ids: list[str],
    *,
    now: datetime | None = None,
) -> bool:
    """The row's handler: tells the owner what still waits of these parcels. True when told."""
    now = now or datetime.now(UTC)
    if await verified_owner(session, profile_id, now) != user_id:
        return False
    ids: list[uuid.UUID] = []
    for raw in order_ids:
        try:
            ids.append(uuid.UUID(str(raw)))
        except ValueError:
            continue
    if not ids:
        return False
    parcels, amount = (
        await session.execute(
            select(func.count(), func.coalesce(func.sum(Order.total), 0)).where(
                and_(Order.id.in_(ids), Order.store_profile_id == profile_id, cash_waiting_sql())
            )
        )
    ).one()
    if not parcels:
        return False
    days = int(await get_setting(session, "cash_waiting_days"))
    await notify_user(
        session,
        user_id,
        KIND,
        {
            "profile_id": str(profile_id),
            "parcels": int(parcels),
            "days": days,
            "amount": str(Decimal(str(amount)).quantize(THREE)),
        },
    )
    return True
