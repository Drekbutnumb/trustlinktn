"""Answers 1 and 4 of "Quatre réponses": where the store loses money, and how its carriers do.

- A parcel is an order handed over in the period (shipped, delivered, refused or returned, by the
  day it was shipped), delivery by a company or by the store itself, never a pickup.
- It came back when it is `returned` or `refused` (at the door): the store loses its delivery fee
  (`orders.fee`; an order-book order has none) and the shipping.
- The reason is read from the note of the order's last "returned" / "refused" event, when the store
  gave one: "reason: unreachable" (a code of `analysis_return_reasons`); a parcel refused at the
  door with no note says so; a note that is not a code is "other"; a returned parcel with no note
  has no reason, it is left out of `reasons`.
"""

import re
import uuid
from decimal import Decimal

from sqlalchemy import and_, extract, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_analysis_schemas import (
    AnalysisCarrierOut,
    AnalysisGovernorateOut,
    AnalysisLossesOut,
    AnalysisReasonOut,
)
from app.models.commerce import Carrier, Order, OrderEvent
from app.models.stores import Governorate
from app.services.settings import get_setting
from app.services.store_analysis.common import CURRENCY, Period
from app.services.store_board.common import BACK_STATUSES
from app.services.store_page.common import labels
from app.services.store_today.rules import rules_of

SENT_STATUSES = ("shipped", "delivered", "refused", "returned")
THREE = Decimal("0.001")
_REASON = re.compile(r"^\s*(?:reason|returned|refused)\s*:\s*([a-z_]+)\s*$", re.IGNORECASE)


def parcel_sql(profile_id: uuid.UUID, period: Period):
    """SQL condition: a parcel of this store handed over in the period (a pickup is not one)."""
    sent_on = func.coalesce(Order.shipped_at, Order.created_at)
    return and_(
        Order.store_profile_id == profile_id,
        Order.status.in_(SENT_STATUSES),
        func.coalesce(Order.delivery_mode_code, "carrier") != "pickup",
        sent_on >= period.start,
        sent_on < period.end,
    )


def reason_of(note: str | None, status: str, codes: list[str]) -> str | None:
    """Why a parcel came back, from the note of its move (see the module docstring)."""
    text = (note or "").strip()
    if text:
        match = _REASON.match(text)
        word = (match.group(1) if match else text).lower()
        if word in codes:
            return word
        return "other" if "other" in codes else None
    if status == "refused" and "refused_at_door" in codes:
        return "refused_at_door"
    return None


class LossesService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def losses(self, profile_id: uuid.UUID, period: Period) -> AnalysisLossesOut:
        parcel = parcel_sql(profile_id, period)
        back = Order.status.in_(BACK_STATUSES)
        sent, returned, fees = (
            await self.s.execute(
                select(
                    func.count(),
                    func.count().filter(back),
                    func.coalesce(func.sum(func.coalesce(Order.fee, 0)).filter(back), 0),
                ).where(parcel)
            )
        ).one()
        places = {g.code: g for g in await self.s.scalars(select(Governorate))}
        by_place = [
            AnalysisGovernorateOut(code=code, name=labels(places[code]), sent=n, returned=back_n)
            for code, n, back_n in (
                await self.s.execute(
                    select(Order.governorate_code, func.count(), func.count().filter(back))
                    .where(parcel, Order.governorate_code.is_not(None))
                    .group_by(Order.governorate_code)
                )
            ).all()
            if code in places
        ]
        by_place.sort(key=lambda g: (-g.returned, -g.sent, g.code))
        rules = await rules_of(self.s, profile_id)
        return AnalysisLossesOut(
            sent=sent,
            returned=returned,
            fees_lost=Decimal(str(fees)).quantize(THREE),
            currency=CURRENCY,
            by_governorate=by_place,
            reasons=await self._reasons(parcel, back),
            call_rule_on=list(rules.call_before),
        )

    async def _reasons(self, parcel, back) -> list[AnalysisReasonOut]:
        codes = [str(c) for c in await get_setting(self.s, "analysis_return_reasons")]
        orders = (await self.s.execute(select(Order.id, Order.status).where(parcel, back))).all()
        if not orders:
            return []
        notes: dict[uuid.UUID, str | None] = {}
        events = await self.s.execute(
            select(OrderEvent.order_id, OrderEvent.note)
            .where(
                OrderEvent.order_id.in_(select(Order.id).where(parcel, back)),
                OrderEvent.status.in_(BACK_STATUSES),
            )
            .order_by(OrderEvent.created_at)
        )
        for order_id, note in events:
            notes[order_id] = note  # the last move wins
        count: dict[str, int] = {}
        for order_id, status in orders:
            reason = reason_of(notes.get(order_id), status, codes)
            if reason is not None:
                count[reason] = count.get(reason, 0) + 1
        return [
            AnalysisReasonOut(code=c, n=n)
            for c, n in sorted(count.items(), key=lambda x: (-x[1], x[0]))
        ]

    async def carriers(self, profile_id: uuid.UUID, period: Period) -> list[AnalysisCarrierOut]:
        """The companies the store shipped with in the period: parcels, those that came back, and
        the median days to deliver (delivered parcels only)."""
        days = extract("epoch", Order.delivered_at - Order.shipped_at) / 86400.0
        median = (
            func.percentile_cont(0.5)
            .within_group(days)
            .filter(Order.delivered_at.is_not(None), Order.shipped_at.is_not(None))
        )
        rows = (
            await self.s.execute(
                select(
                    Order.carrier_code,
                    func.count(),
                    func.count().filter(Order.status.in_(BACK_STATUSES)),
                    median,
                )
                .where(parcel_sql(profile_id, period), Order.carrier_code.is_not(None))
                .group_by(Order.carrier_code)
            )
        ).all()
        names = {c.code: c.name for c in await self.s.scalars(select(Carrier))}
        out = [
            AnalysisCarrierOut(
                code=code,
                name=names.get(code, code),
                parcels=n,
                returned=back_n,
                days_median=round(float(med), 1) if med is not None else None,
            )
            for code, n, back_n, med in rows
        ]
        return sorted(out, key=lambda c: (-c.parcels, c.code))
