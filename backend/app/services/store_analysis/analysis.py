"""`GET /me/store/analysis`: the store's "Quatre réponses" for a period (DSH-4).

1. Where do I lose money? (`losses.py`)     parcels that came back, by governorate and reason;
2. What sells? (`sells.py`)                 views, opens, saves, orders, orders per 100 people;
3. Is it as pictured? (`sells.py`)          the shown answers, by product;
4. Is my carrier reliable? (`losses.py`)    parcels, returns and delivery time per company;
and the orders day by day (with the period before) and hour by hour.

Only the store's own figures; a buyer is never named and a phone or an address is never read here.
"""

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_analysis_schemas import AnalysisDayOut, AnalysisHourOut, StoreAnalysisOut
from app.models.commerce import Order
from app.models.users import User
from app.services.my_store import require_my_verified_store
from app.services.store_analysis.common import Period, resolve_period, tunis_day, tunis_hour
from app.services.store_analysis.losses import LossesService
from app.services.store_analysis.sells import SellsService, counted_sql


class AnalysisService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def analysis(self, user: User, days: int | None) -> StoreAnalysisOut:
        """`404 no_store`, `403 store_not_verified`, `422 invalid_period`."""
        ref = await require_my_verified_store(self.s, user)
        period = await resolve_period(self.s, days)
        pid = ref.profile.id
        losses, sells = LossesService(self.s), SellsService(self.s)
        return StoreAnalysisOut(
            days=period.days,
            losses=await losses.losses(pid, period),
            sells=await sells.sells(pid, period),
            pictured=await sells.pictured(pid, period),
            carriers=await losses.carriers(pid, period),
            per_day=await self._per_day(pid, period),
            hours=await self._hours(pid, period),
        )

    async def _per_day(self, pid, period: Period) -> list[AnalysisDayOut]:
        """Orders received each Tunis day, with the same day of the period before."""
        day = tunis_day(Order.created_at)
        counted = dict(
            (
                await self.s.execute(
                    select(day, func.count())
                    .where(
                        Order.store_profile_id == pid,
                        counted_sql(),
                        Order.created_at >= period.prev_start,
                        Order.created_at < period.end,
                    )
                    .group_by(day)
                )
            ).all()
        )
        back = timedelta(days=period.days)
        return [
            AnalysisDayOut(day=d, orders=counted.get(d, 0), previous=counted.get(d - back, 0))
            for d in period.day_list()
        ]

    async def _hours(self, pid, period: Period) -> list[AnalysisHourOut]:
        hour = tunis_hour(Order.created_at)
        counted = {
            int(h): n
            for h, n in (
                await self.s.execute(
                    select(hour, func.count())
                    .where(
                        Order.store_profile_id == pid,
                        counted_sql(),
                        Order.created_at >= period.start,
                        Order.created_at < period.end,
                    )
                    .group_by(hour)
                )
            ).all()
        }
        return [AnalysisHourOut(hour=h, orders=counted.get(h, 0)) for h in range(24)]
