"""What the trace and the flags both read: an account's buyer checks and orders over a window,
and the store it ran at a time."""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order
from app.models.ownership import OwnershipPeriod
from app.models.system import Lookup
from app.services.market_orders.common import StoreLine, store_lines

BUYER_CHECK = "buyer_check"


def shown_reports():
    """Lookups that showed a buyer report (a store's check: a moderator's carries no code)."""
    return (
        Lookup.purpose == BUYER_CHECK,
        Lookup.watermark_code.is_not(None),
        Lookup.user_id.is_not(None),
    )


@dataclass
class AccountNumbers:
    window_days: int
    checks: int  # buyer reports shown in the window
    numbers: int  # different numbers among them
    orders: int  # the account's orders (order book and Marché) in the window
    checks_total: int  # buyer reports shown since the account exists

    @property
    def ratio(self) -> float:
        return round(self.checks / max(self.orders, 1), 1)


async def account_numbers(
    session: AsyncSession, user_id: uuid.UUID, now: datetime, days: int
) -> AccountNumbers:
    since = now - timedelta(days=days)
    checks, numbers = (
        await session.execute(
            select(func.count(), func.count(func.distinct(Lookup.query_hmac))).where(
                *shown_reports(), Lookup.user_id == user_id, Lookup.created_at >= since
            )
        )
    ).one()
    total = await session.scalar(
        select(func.count()).select_from(Lookup).where(*shown_reports(), Lookup.user_id == user_id)
    )
    orders = await session.scalar(
        select(func.count())
        .select_from(Order)
        .where(Order.seller_user_id == user_id, Order.created_at >= since)
    )
    return AccountNumbers(days, int(checks), int(numbers), int(orders or 0), int(total or 0))


async def store_at(session: AsyncSession, user_id: uuid.UUID, at: datetime) -> StoreLine | None:
    """The store the account ran at that time (the latest ownership started before it), else
    its oldest one; None for an account that never ran a store."""
    periods = list(
        await session.scalars(
            select(OwnershipPeriod)
            .where(OwnershipPeriod.user_id == user_id)
            .order_by(OwnershipPeriod.started_at.desc())
        )
    )
    if not periods:
        return None
    chosen = next((p for p in periods if p.started_at <= at + timedelta(seconds=1)), periods[-1])
    return (await store_lines(session, [chosen.profile_id])).get(chosen.profile_id)
