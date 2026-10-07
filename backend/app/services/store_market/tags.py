"""DSH-6, "Hashtags": the hashtags of the store and the ones buyers search, in numbers.

A hashtag is a search key (never a page): a buyer who searches "lin" finds the products that carry
#lin. For each hashtag listed:

- `mine`: my published products that carry it;
- `market`: every product the Marché shows that carries it;
- `trend`: the searches whose words carry it, the last 7 days against the 7 before (every spelling
  of a hashtag is the same key: "kattan", "كتان" and "lin" count together).

The list is my hashtags (on my products, and the ones of my shop) plus the hashtags buyers searched
in the last 14 days that some product carries, the most searched first, then mine, then the
market's. Counts only: nobody who searched is behind a number.
"""

from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_market_schemas import MarketTagOut, TagTrendOut
from app.models.catalogue import MarketSearch, Product
from app.models.stores import StoreDetails
from app.services.catalogue.hashtags import hashtag_key
from app.services.catalogue.visibility import has_any_hashtag, public_clause
from app.services.my_store import MyStoreRef
from app.services.store_market.common import int_setting

TREND_DAYS = 7


async def search_keys(session: AsyncSession, now: datetime) -> tuple[Counter, Counter]:
    """(searches in the last 7 days, in the 7 before) per hashtag key: each word of each logged
    search read as a hashtag key."""
    cut = now - timedelta(days=TREND_DAYS)
    recent = func.sum(case((MarketSearch.created_at >= cut, 1), else_=0))
    before = func.sum(case((MarketSearch.created_at < cut, 1), else_=0))
    rows = await session.execute(
        select(MarketSearch.q, recent, before)
        .where(MarketSearch.created_at >= now - timedelta(days=2 * TREND_DAYS))
        .group_by(MarketSearch.q)
        .limit(await int_setting(session, "store_market_tags_scan"))
    )
    current: Counter = Counter()
    previous: Counter = Counter()
    for q, now_n, before_n in rows:
        for key in {hashtag_key(word) for word in q.split()} - {""}:
            current[key] += int(now_n or 0)
            previous[key] += int(before_n or 0)
    return current, previous


async def market_counts(session: AsyncSession, keys: set[str]) -> Counter:
    """How many products the Marché shows carry each of these hashtag keys."""
    if not keys:
        return Counter()
    wanted = sorted(keys)
    tags = (
        select(func.unnest(Product.hashtags).label("h"))
        .where(public_clause(), has_any_hashtag(wanted))
        .subquery()
    )
    rows = await session.execute(
        select(tags.c.h, func.count()).where(tags.c.h.in_(wanted)).group_by(tags.c.h)
    )
    return Counter({h: int(n) for h, n in rows})


async def my_counts(session: AsyncSession, ref: MyStoreRef) -> tuple[Counter, set[str]]:
    """(published products of mine per hashtag key, the keys of my shop's own hashtags)."""
    counts: Counter = Counter()
    lists = await session.scalars(
        select(Product.hashtags).where(
            Product.profile_id == ref.profile.id,
            Product.status == "published",
            Product.removed_at.is_(None),
        )
    )
    for tags in lists:
        counts.update(set(tags or []))
    shop = await session.scalar(
        select(StoreDetails.hashtags).where(StoreDetails.profile_id == ref.profile.id)
    )
    return counts, {k for k in (hashtag_key(t) for t in shop or []) if k}


def percent(current: int, previous: int) -> int | None:
    """The change in percent; None when there was nothing before."""
    return None if previous <= 0 else round((current - previous) * 100 / previous)


async def tags(session: AsyncSession, ref: MyStoreRef) -> list[MarketTagOut]:
    now = datetime.now(UTC)
    current, previous = await search_keys(session, now)
    mine, shop = await my_counts(session, ref)
    searched = {k for k in current.keys() | previous.keys() if current[k] + previous[k] > 0}
    market = await market_counts(session, set(mine) | shop | searched)
    keys = set(mine) | shop | {k for k in searched if market[k] > 0}
    rows = [
        MarketTagOut(
            tag=key,
            mine=mine[key],
            market=market[key],
            trend=TagTrendOut(
                searches=current[key],
                previous=previous[key],
                percent=percent(current[key], previous[key]),
            ),
        )
        for key in keys
    ]
    rows.sort(key=lambda t: (-t.trend.searches, -t.mine, -t.market, t.tag))
    return rows[: await int_setting(session, "store_market_tags_max")]
