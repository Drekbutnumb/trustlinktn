import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from statistics import median

from redis.asyncio import Redis
from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_market_schemas import MarketBenchOut, MarketBenchRowOut
from app.models.catalogue import Product
from app.models.commerce import Order
from app.models.ownership import OwnershipPeriod
from app.models.stores import Category, StoreDetails
from app.services.commerce_facts import finished_sql
from app.services.conversations.reply_time import reply_hours_many
from app.services.my_store import MyStoreRef
from app.services.settings import get_setting
from app.services.store_page.common import code_name, live_period

ROWS = (
    ("reply_time", "minutes", 0, True),
    ("delivery_days", "days", 1, True),
    ("as_pictured", "percent", 1, False),
)
KEYS = [key for key, *_ in ROWS]
CACHE_KEY = "store_bench:v1:{category}"


@dataclass
class Numbers:
    reply_time: float | None = None
    delivery_days: float | None = None
    as_pictured: float | None = None


def percentile(values: list[float], share: float) -> float:
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    at = share * (len(ordered) - 1)
    low = int(at)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (at - low)


def spread(values: list[float]) -> dict[str, float]:
    return {
        "median": float(median(values)),
        "low": percentile(values, 0.1),
        "high": percentile(values, 0.9),
    }


async def main_categories(
    session: AsyncSession, profile_ids: list[uuid.UUID]
) -> dict[uuid.UUID, str]:
    out: dict[uuid.UUID, str] = {}
    if not profile_ids:
        return out
    counts = (
        await session.execute(
            select(Product.profile_id, Product.category_code, func.count())
            .where(
                Product.profile_id.in_(profile_ids),
                Product.status == "published",
                Product.removed_at.is_(None),
            )
            .group_by(Product.profile_id, Product.category_code)
        )
    ).all()
    best: dict[uuid.UUID, tuple[int, str]] = {}
    for profile_id, category, n in counts:
        if profile_id not in best or (-n, category) < (-best[profile_id][0], best[profile_id][1]):
            best[profile_id] = (n, category)
    out.update({pid: category for pid, (_, category) in best.items()})
    declared = (
        await session.execute(
            select(StoreDetails.profile_id, StoreDetails.category_codes).where(
                StoreDetails.profile_id.in_([p for p in profile_ids if p not in out])
            )
        )
    ).all()
    for profile_id, codes in declared:
        if codes:
            out[profile_id] = codes[0]
    return out


async def numbers_of(
    session: AsyncSession, profile_ids: list[uuid.UUID], since: datetime
) -> dict[uuid.UUID, Numbers]:
    found = {pid: Numbers() for pid in profile_ids}
    if not profile_ids:
        return found
    delivered = func.coalesce(Order.delivered_at, Order.buyer_received_at)
    rows = (
        await session.execute(
            select(
                Order.store_profile_id,
                func.extract("epoch", delivered - Order.created_at),
            ).where(
                Order.store_profile_id.in_(profile_ids),
                Order.source == "market",
                finished_sql(),
                Order.buyer_received_at >= since,
            )
        )
    ).all()
    per_store: dict[uuid.UUID, list[float]] = {}
    for profile_id, seconds in rows:
        if seconds is not None and seconds >= 0:
            per_store.setdefault(profile_id, []).append(float(seconds))
    for profile_id, seconds in per_store.items():
        found[profile_id].delivery_days = median(seconds) / 86400
    minimum = int(await get_setting(session, "bench_min_answers"))
    answers = (
        await session.execute(
            select(
                Order.store_profile_id,
                func.count().filter(Order.as_pictured.is_(True)),
                func.count(),
            )
            .where(
                Order.store_profile_id.in_(profile_ids),
                Order.source == "market",
                Order.outcome_shown_at.is_not(None),
                Order.outcome_shown_at >= since,
                Order.as_pictured.is_not(None),
            )
            .group_by(Order.store_profile_id)
        )
    ).all()
    for profile_id, yes, total in answers:
        if total >= max(minimum, 1):
            found[profile_id].as_pictured = yes * 100.0 / total
    for profile_id, hours in (await reply_hours_many(session, profile_ids)).items():
        if hours is not None:
            found[profile_id].reply_time = hours * 60
    return found


async def category_store_ids(
    session: AsyncSession, category: str, since: datetime
) -> list[uuid.UUID]:
    verified = exists().where(OwnershipPeriod.profile_id == StoreDetails.profile_id, *live_period())
    candidates = list(
        await session.scalars(
            select(StoreDetails.profile_id).where(
                StoreDetails.status == "open",
                verified,
                exists().where(
                    Order.store_profile_id == StoreDetails.profile_id,
                    Order.source == "market",
                    finished_sql(),
                    Order.buyer_received_at >= since,
                ),
            )
        )
    )
    mains = await main_categories(session, candidates)
    return [pid for pid in candidates if mains.get(pid) == category]


class BenchService:
    def __init__(self, session: AsyncSession, redis: Redis | None = None):
        self.s = session
        self.redis = redis

    async def _category(self, ref: MyStoreRef) -> Category | None:
        code = (await main_categories(self.s, [ref.profile.id])).get(ref.profile.id)
        return await self.s.get(Category, code) if code else None

    async def _spread(self, category: str, since: datetime) -> dict:
        ttl = int(await get_setting(self.s, "bench_cache_seconds"))
        key = CACHE_KEY.format(category=category)
        if self.redis is not None and ttl > 0:
            cached = await self.redis.get(key)
            if cached:
                return json.loads(cached)
        ids = await category_store_ids(self.s, category, since)
        numbers = await numbers_of(self.s, ids, since)
        rows: dict[str, dict] = {}
        for name in KEYS:
            values = [v for n in numbers.values() if (v := getattr(n, name)) is not None]
            rows[name] = {"n": len(values), **(spread(values) if values else {})}
        data = {"stores": len(ids), "rows": rows}
        if self.redis is not None and ttl > 0:
            await self.redis.set(key, json.dumps(data), ex=ttl)
        return data

    async def bench(self, ref: MyStoreRef) -> MarketBenchOut:
        since = datetime.now(UTC) - timedelta(days=int(await get_setting(self.s, "bench_days")))
        mine = (await numbers_of(self.s, [ref.profile.id], since))[ref.profile.id]
        category = await self._category(ref)
        data = await self._spread(category.code, since) if category else {"stores": 0, "rows": {}}
        minimum = int(await get_setting(self.s, "bench_min_stores"))
        out = []
        for name, unit, decimals, lower_is_better in ROWS:
            row = data["rows"].get(name, {"n": 0})
            shown = row["n"] > 0 and row["n"] >= minimum
            own, mid = getattr(mine, name), row.get("median") if shown else None
            own = None if own is None else round(own, decimals)
            mid = None if mid is None else round(mid, decimals)
            better = None
            if own is not None and mid is not None:
                better = own < mid if lower_is_better else own > mid
            out.append(
                MarketBenchRowOut(
                    key=name,
                    mine=own,
                    median=mid,
                    low=round(row["low"], decimals) if shown else None,
                    high=round(row["high"], decimals) if shown else None,
                    unit=unit,
                    better=better,
                    under_five=not shown,
                )
            )
        return MarketBenchOut(
            category=code_name(category) if category else None,
            stores=data["stores"],
            rows=out,
        )
