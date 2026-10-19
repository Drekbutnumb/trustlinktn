from collections import Counter
from datetime import UTC, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_today_schemas import (
    StoreHeaderOut,
    StoreTabCountsOut,
    TodayDayOut,
    TodayGlanceOut,
    TodaySinceOut,
)
from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.catalogue import Product, ProductComment
from app.models.commerce import Order, StoreRating
from app.models.users import User
from app.services.conversations.queries import messages_unread
from app.services.conversations.reply_time import reply_hours
from app.services.my_store import require_my_verified_store
from app.services.store_board.common import cash_waiting_sql
from app.services.store_page.facts import facts
from app.services.store_settings.view import StoreSettingsService
from app.services.store_today.today import TodayService, task_total

WEEK_DAYS = 7
NOT_SALES = ("cancelled", "declined")


def start_of_day(now: datetime, days_back: int = 0) -> datetime:
    local = now.astimezone(TUNIS).date() - timedelta(days=days_back)
    return datetime.combine(local, time.min, tzinfo=TUNIS).astimezone(UTC)


class GlanceService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def glance(self, user: User, now: datetime | None = None) -> TodayGlanceOut:
        ref = await require_my_verified_store(self.s, user)
        pid = ref.profile.id
        now = now or datetime.now(UTC)
        today = await TodayService(self.s).get(user, now)
        tasks = [t for g in today.groups for t in g.tasks]

        since_at = now - timedelta(days=1)
        orders_today = await self._orders_between(pid, start_of_day(now), now)
        orders_yesterday = await self._orders_between(
            pid, start_of_day(now, 1), now - timedelta(days=1)
        )
        cash, parcels = (
            await self.s.execute(
                select(func.coalesce(func.sum(Order.total), 0), func.count()).where(
                    Order.store_profile_id == pid, cash_waiting_sql()
                )
            )
        ).one()

        first = start_of_day(now, WEEK_DAYS - 1)
        rows = await self.s.scalars(
            select(Order.created_at).where(
                Order.store_profile_id == pid,
                Order.created_at >= start_of_day(now, 2 * WEEK_DAYS - 1),
                Order.status.notin_(NOT_SALES),
            )
        )
        per_day: Counter = Counter()
        before = 0
        for created in rows:
            if created >= first:
                per_day[created.astimezone(TUNIS).date()] += 1
            else:
                before += 1
        days = [
            (now.astimezone(TUNIS).date() - timedelta(days=n)) for n in range(WEEK_DAYS - 1, -1, -1)
        ]
        week = [TodayDayOut(day=d, orders=per_day.get(d, 0)) for d in days]

        return TodayGlanceOut(
            count=len(tasks),
            most_urgent=tasks[0] if tasks else None,
            since=TodaySinceOut(
                at=since_at,
                orders=await self._orders_between(pid, since_at, now),
                questions=await self._questions_since(pid, since_at),
                reviews=await self._reviews_since(pid, since_at),
                delivered=await self._delivered_since(pid, since_at),
            ),
            orders_today=orders_today,
            orders_yesterday=orders_yesterday,
            to_ship=today.tiles.to_ship,
            cash_waiting=Decimal(cash).quantize(Decimal("0.001")),
            cash_parcels=parcels,
            reply_hours=await reply_hours(self.s, pid, now),
            week=week,
            week_total=sum(d.orders for d in week),
            week_before=before,
        )

    async def tab_counts(self, user: User) -> StoreTabCountsOut:
        today = await TodayService(self.s).get(user)
        settings = await StoreSettingsService(self.s, get_crypto()).get(user)
        record = await facts(self.s, settings.profile_id)
        return StoreTabCountsOut(
            store=StoreHeaderOut(
                name=settings.name, slug=settings.slug, tier=record.evidence_state
            ),
            today=task_total(today),
            orders=today.tiles.to_confirm + today.tiles.to_ship,
            messages=await messages_unread(self.s, user.id),
            reputation=today.tiles.to_answer,
        )

    async def _orders_between(self, pid, start: datetime, end: datetime) -> int:
        return (
            await self.s.scalar(
                select(func.count()).where(
                    Order.store_profile_id == pid,
                    Order.created_at >= start,
                    Order.created_at < end,
                    Order.status.notin_(NOT_SALES),
                )
            )
            or 0
        )

    async def _questions_since(self, pid, since: datetime) -> int:
        return (
            await self.s.scalar(
                select(func.count())
                .select_from(ProductComment)
                .join(Product, Product.id == ProductComment.product_id)
                .where(
                    Product.profile_id == pid,
                    ProductComment.kind == "question",
                    ProductComment.parent_id.is_(None),
                    ProductComment.created_at >= since,
                )
            )
            or 0
        )

    async def _reviews_since(self, pid, since: datetime) -> int:
        return (
            await self.s.scalar(
                select(func.count()).where(
                    StoreRating.profile_id == pid, StoreRating.created_at >= since
                )
            )
            or 0
        )

    async def _delivered_since(self, pid, since: datetime) -> int:
        return (
            await self.s.scalar(
                select(func.count()).where(
                    Order.store_profile_id == pid,
                    Order.delivered_at.is_not(None),
                    Order.delivered_at >= since,
                )
            )
            or 0
        )
