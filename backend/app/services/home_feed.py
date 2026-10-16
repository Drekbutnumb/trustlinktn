"""The home's Litiges side, the platform's part (build map section 3, HOME-3, HOME-4, HOME-7):
the week's counts on the platform, what changed at the stores a reader follows, and the guided
tours an account has seen. The reader's own part is services/home.py.

Counts only and public facts: nothing here lists a person, a number, a buyer or a delivery agent.
Store news reads the public rules of each kind of fact: the public projection's
(services/public_disputes.py) for disputes, so a private, pulled-back or dismissed claim never
shows; the Marché's (services/catalogue/visibility.py) for products, so a draft, a paused or
removed product, or a store that is not open, never shows; the store's facts record's
(services/store_page/facts.py) for its finished orders, counted, never a buyer.
"""

import json
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation

from redis.asyncio import Redis
from sqlalchemy import and_, delete, func, literal_column, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import ValidationFailedError
from app.core.tz import TIMEZONE, TUNIS, tunis_today
from app.models.catalogue import Product, ProductEvent
from app.models.claims import Claim, ClaimEntry, ClaimOutcome
from app.models.commerce import Order
from app.models.community import StoreFollow
from app.models.home import UserTour
from app.models.identity import IdentifierLink, Profile
from app.models.users import User
from app.services.catalogue.visibility import public_clause
from app.services.home import StoreRef, store_refs
from app.services.public_disputes import PublicDisputes, activity_sql, listed_sql, published_at
from app.services.settings import get_setting
from app.services.store_page.facts import finished_sql

WEEK_DAYS = 7
WEEK_CACHE_KEY = "home:week:v1:{day}"  # the version is in the key: change the shape, bump it
NEWS_KINDS = (
    "dispute_new",
    "dispute_answered",
    "dispute_resolved",
    "dispute_decided",
    "product_new",
    "product_price",
    "product_back",
    "order_milestone",
)
# The product history's events that are news for a follower (ProductEvent kinds).
_PRICE_EVENTS = ("price_changed", "promo_started")
_BACK_EVENT = "back_in_stock"
_NEWS_POOL = 500  # product rows read before they are grouped and cut
# A promotion that starts with the first publication is the new product, not a price change.
_SAME_MOMENT = timedelta(minutes=5)
TOUR_KEY = re.compile(r"^[a-z0-9][a-z0-9.\-]{0,47}$")


# ---------- HOME-3: the week on the platform ----------


@dataclass
class WeekDay:
    date: date
    filed: int
    resolved: int


@dataclass
class WeekStats:
    from_date: date
    to_date: date
    filed: int  # claims filed in the 7 Tunis days (every kind, counted, never listed)
    # First answers whose time ran out in the 7 days, and how many came in time: the app shows
    # answered_in_time / answers_due as a share.
    answers_due: int
    answered_in_time: int
    resolved: int  # settled by both sides in the 7 days
    days: list[WeekDay]


def _encode(w: WeekStats) -> str:
    return json.dumps(
        {
            "from": w.from_date.isoformat(),
            "to": w.to_date.isoformat(),
            "filed": w.filed,
            "answers_due": w.answers_due,
            "answered_in_time": w.answered_in_time,
            "resolved": w.resolved,
            "days": [[d.date.isoformat(), d.filed, d.resolved] for d in w.days],
        }
    )


def _decode(raw: str) -> WeekStats:
    x = json.loads(raw)
    return WeekStats(
        from_date=date.fromisoformat(x["from"]),
        to_date=date.fromisoformat(x["to"]),
        filed=int(x["filed"]),
        answers_due=int(x["answers_due"]),
        answered_in_time=int(x["answered_in_time"]),
        resolved=int(x["resolved"]),
        days=[WeekDay(date.fromisoformat(d), int(f), int(r)) for d, f, r in x["days"]],
    )


async def week_stats(session: AsyncSession, redis: Redis) -> WeekStats:
    """The last 7 Tunis days on the platform, cached a few minutes (setting
    home_week_cache_seconds). A damaged cache entry is recomputed."""
    today = tunis_today()
    key = WEEK_CACHE_KEY.format(day=today.isoformat())
    cached = await redis.get(key)
    if cached:
        try:
            return _decode(cached)
        except (ValueError, KeyError, TypeError):
            pass
    stats = await _compute_week(session, today)
    ttl = int(await get_setting(session, "home_week_cache_seconds"))
    await redis.set(key, _encode(stats), ex=max(ttl, 1))
    return stats


async def _compute_week(session: AsyncSession, today: date) -> WeekStats:
    first = today - timedelta(days=WEEK_DAYS - 1)
    lo = datetime.combine(first, time.min, tzinfo=TUNIS)
    hi = datetime.combine(today + timedelta(days=1), time.min, tzinfo=TUNIS)

    def tunis_day(column):
        return func.date(func.timezone(literal_column(f"'{TIMEZONE}'"), column))

    filed_day, resolved_day = tunis_day(Claim.created_at), tunis_day(Claim.resolved_at)
    filed = dict(
        (
            await session.execute(
                select(filed_day, func.count())
                .where(
                    Claim.created_at >= lo,
                    Claim.created_at < hi,
                    Claim.status != "removed_by_moderation",
                )
                .group_by(filed_day)
            )
        ).all()
    )
    resolved = dict(
        (
            await session.execute(
                select(resolved_day, func.count())
                .where(
                    Claim.status == "resolved_by_agreement",
                    Claim.resolved_at >= lo,
                    Claim.resolved_at < hi,
                )
                .group_by(resolved_day)
            )
        ).all()
    )
    first_answer = (
        select(func.min(ClaimEntry.created_at))
        .where(
            ClaimEntry.claim_id == Claim.id,
            ClaimEntry.role == "respondent",
            ClaimEntry.status == "visible",
        )
        .correlate(Claim)
        .scalar_subquery()
    )
    due = (
        await session.execute(
            select(Claim.response_deadline, first_answer).where(
                Claim.response_deadline >= lo,
                Claim.response_deadline <= min(datetime.now(UTC), hi),
                Claim.status.not_in(("submitted", "removed_by_moderation")),
            )
        )
    ).all()
    days = [
        WeekDay(d, int(filed.get(d, 0)), int(resolved.get(d, 0)))
        for d in (first + timedelta(days=i) for i in range(WEEK_DAYS))
    ]
    return WeekStats(
        from_date=first,
        to_date=today,
        filed=sum(d.filed for d in days),
        answers_due=len(due),
        answered_in_time=sum(1 for deadline, at in due if at is not None and at <= deadline),
        resolved=sum(d.resolved for d in days),
        days=days,
    )


# ---------- HOME-4: what changed at the stores I follow ----------


@dataclass
class NewsProduct:
    id: uuid.UUID
    name: str


@dataclass
class NewsItem:
    store: StoreRef
    # dispute_new | dispute_answered | dispute_resolved | dispute_decided | product_new |
    # product_price | product_back | order_milestone
    kind: str
    at: datetime
    link: str | None  # the website path it opens (null: a store without a page here)
    case_number: str | None = None  # dispute_*
    product: NewsProduct | None = None  # product_*: the product (product_new: the newest)
    # product_new: products put online that Tunis day; order_milestone: the store's Nth finished
    # order (delivered and received), the same count as its facts record
    count: int | None = None
    price_old: Decimal | None = None  # product_price: from
    price_new: Decimal | None = None  # product_price: to
    currency: str | None = None


async def store_news(
    session: AsyncSession, crypto: IdentifierCrypto, user: User, days: int
) -> list[NewsItem]:
    """What moved in the last `days` days at the stores the reader follows, newest first, at
    most `home_news_max_items`:
    - their public disputes: one went public, the store answered, both sides settled, a
      moderator decided (the store, the code and the time: the thread has the rest);
    - their Marché products: put online (one item per store and Tunis day, with how many), a new
      price or a promotion (from, to), back in stock (the newest of each, per product);
    - their finished orders: one item per store, the count it reached (its facts record's)."""
    limit = int(await get_setting(session, "home_news_max_items"))
    max_stores = int(await get_setting(session, "home_following_max_stores"))
    followed = list(
        await session.scalars(
            select(StoreFollow.profile_id)
            .where(StoreFollow.user_id == user.id)
            .order_by(StoreFollow.created_at.desc(), StoreFollow.id.desc())
            .limit(max_stores)
        )
    )
    if not followed:
        return []
    since = datetime.now(UTC) - timedelta(days=days)
    refs = await store_refs(session, followed)
    items = [
        *await _dispute_news(session, crypto, followed, refs, since),
        *await _product_news(session, followed, refs, since),
        *await _order_news(session, followed, refs, since),
    ]
    items.sort(key=lambda i: i.at, reverse=True)
    return items[:limit]


async def _dispute_news(
    session: AsyncSession,
    crypto: IdentifierCrypto,
    followed: list[uuid.UUID],
    refs: dict[uuid.UUID, StoreRef],
    since: datetime,
) -> list[NewsItem]:
    """The listed disputes' moves (public ones only)."""
    disputes = PublicDisputes(session, crypto)
    store_of: dict[uuid.UUID, uuid.UUID] = {}  # a store's identifiers (earlier names too) -> it
    for profile in await session.scalars(select(Profile).where(Profile.id.in_(followed))):
        for identifier_id in await disputes.store_identifiers(profile):
            store_of.setdefault(identifier_id, profile.id)
    if not store_of:
        return []
    claims = list(
        await session.scalars(
            select(Claim).where(
                listed_sql(),
                Claim.direction == "buyer_to_seller",
                Claim.target_identifier_id.in_(list(store_of)),
                activity_sql() >= since,
            )
        )
    )
    if not claims:
        return []
    first_answer = dict(
        (
            await session.execute(
                select(ClaimEntry.claim_id, func.min(ClaimEntry.created_at))
                .where(
                    ClaimEntry.claim_id.in_([c.id for c in claims]),
                    ClaimEntry.role == "respondent",
                    ClaimEntry.status == "visible",
                )
                .group_by(ClaimEntry.claim_id)
            )
        ).all()
    )
    outcomes = {
        o.code: o
        for o in await session.scalars(
            select(ClaimOutcome).where(
                ClaimOutcome.code.in_({c.outcome_code for c in claims if c.outcome_code})
            )
        )
    }
    events: list[tuple[datetime, str, Claim]] = []
    for c in claims:
        events.append((published_at(c), "dispute_new", c))
        if c.id in first_answer:
            events.append((first_answer[c.id], "dispute_answered", c))
        outcome = outcomes.get(c.outcome_code or "")
        if outcome is not None and c.outcome_set_at is not None:
            if outcome.category == "resolved":
                events.append((c.outcome_set_at, "dispute_resolved", c))
            elif outcome.set_by == "moderator":
                events.append((c.outcome_set_at, "dispute_decided", c))
    out = []
    for at, kind, c in events:
        store = refs.get(store_of[c.target_identifier_id])
        if at >= since and store is not None and c.case_number:
            out.append(
                NewsItem(store, kind, at, f"/disputes/{c.case_number}", case_number=c.case_number)
            )
    return out


def _money(raw) -> Decimal | None:
    """A price kept in a product's history ("89.000"), or None."""
    if raw is None:
        return None
    try:
        return Decimal(str(raw))
    except InvalidOperation:
        return None


async def _product_news(
    session: AsyncSession,
    followed: list[uuid.UUID],
    refs: dict[uuid.UUID, StoreRef],
    since: datetime,
) -> list[NewsItem]:
    """The followed stores' public products: put online (grouped per store and Tunis day), a new
    price or a promotion, back in stock (the newest of each kind, per product)."""
    out: list[NewsItem] = []
    fresh = (
        await session.execute(
            select(Product.id, Product.name, Product.profile_id, Product.published_at)
            .where(
                Product.profile_id.in_(followed),
                public_clause(),
                Product.published_at >= since,
            )
            .order_by(Product.published_at.desc(), Product.id)
            .limit(_NEWS_POOL)
        )
    ).all()
    put_online: dict[uuid.UUID, datetime] = {}
    days: dict[tuple[uuid.UUID, date], list[tuple[uuid.UUID, str, datetime]]] = {}
    for product_id, name, profile_id, at in fresh:
        put_online[product_id] = at
        days.setdefault((profile_id, at.astimezone(TUNIS).date()), []).append(
            (product_id, name, at)
        )
    for (profile_id, _), rows in days.items():
        store = refs.get(profile_id)
        if store is None:
            continue
        product_id, name, at = rows[0]  # the newest of that day
        several = len(rows) > 1 and store.slug is not None
        out.append(
            NewsItem(
                store,
                "product_new",
                at,
                f"/stores/{store.slug}" if several else f"/products/{product_id}",
                product=NewsProduct(product_id, name),
                count=len(rows),
            )
        )
    events = (
        await session.execute(
            select(
                ProductEvent.kind,
                ProductEvent.data,
                ProductEvent.created_at,
                Product.id,
                Product.name,
                Product.profile_id,
                Product.currency,
            )
            .join(Product, Product.id == ProductEvent.product_id)
            .where(
                Product.profile_id.in_(followed),
                public_clause(),
                ProductEvent.kind.in_((*_PRICE_EVENTS, _BACK_EVENT)),
                ProductEvent.created_at >= since,
            )
            .order_by(ProductEvent.created_at.desc(), ProductEvent.id)
            .limit(_NEWS_POOL)
        )
    ).all()
    seen: set[tuple[uuid.UUID, str]] = set()
    for kind, data, at, product_id, name, profile_id, currency in events:
        store = refs.get(profile_id)
        news = "product_back" if kind == _BACK_EVENT else "product_price"
        if store is None or (product_id, news) in seen:
            continue
        online = put_online.get(product_id)
        if kind == "promo_started" and online is not None and abs(at - online) <= _SAME_MOMENT:
            continue  # the promotion it was put online with: the new product says it
        seen.add((product_id, news))
        item = NewsItem(
            store, news, at, f"/products/{product_id}", product=NewsProduct(product_id, name)
        )
        if news == "product_price":
            old, new = (
                (data.get("old"), data.get("new"))
                if kind == "price_changed"
                else (data.get("price"), data.get("promo_price"))
            )
            item.price_old, item.price_new, item.currency = _money(old), _money(new), currency
        out.append(item)
    return out


async def _store_members(
    session: AsyncSession, followed: list[uuid.UUID]
) -> dict[uuid.UUID, uuid.UUID]:
    """Every profile a followed store's facts are read over (its cluster in the identity graph:
    its earlier handles, the same account elsewhere) -> the followed store. Two queries."""
    member_of = {profile_id: profile_id for profile_id in followed}
    cluster_of = dict(
        (
            await session.execute(
                select(Profile.id, IdentifierLink.cluster_id)
                .join(IdentifierLink, IdentifierLink.identifier_id == Profile.identifier_id)
                .where(Profile.id.in_(followed), IdentifierLink.removed_at.is_(None))
            )
        ).all()
    )
    if not cluster_of:
        return member_of
    stores_of: dict[uuid.UUID, list[uuid.UUID]] = {}
    for profile_id, cluster_id in cluster_of.items():
        stores_of.setdefault(cluster_id, []).append(profile_id)
    members = await session.execute(
        select(Profile.id, IdentifierLink.cluster_id)
        .join(IdentifierLink, IdentifierLink.identifier_id == Profile.identifier_id)
        .where(IdentifierLink.cluster_id.in_(list(stores_of)), IdentifierLink.removed_at.is_(None))
    )
    for member, cluster_id in members:
        member_of.setdefault(member, stores_of[cluster_id][0])
    return member_of


async def _order_news(
    session: AsyncSession,
    followed: list[uuid.UUID],
    refs: dict[uuid.UUID, StoreRef],
    since: datetime,
) -> list[NewsItem]:
    """A followed store whose orders finished in the window (delivered, the buyer said she
    received it, or the timer did): one item, the count it reached and when (the newest one).
    The same rule and the same profiles as its facts record, counted, never a buyer."""
    member_of = await _store_members(session, followed)
    recent = (
        await session.execute(
            select(Order.store_profile_id, func.max(Order.buyer_received_at))
            .where(
                Order.store_profile_id.in_(list(member_of)),
                finished_sql(),
                Order.buyer_received_at >= since,
            )
            .group_by(Order.store_profile_id)
        )
    ).all()
    latest: dict[uuid.UUID, datetime] = {}
    for member, at in recent:
        store = member_of[member]
        latest[store] = max(latest.get(store, at), at)
    if not latest:
        return []
    totals = (
        await session.execute(
            select(Order.store_profile_id, func.count())
            .where(
                Order.store_profile_id.in_([m for m, s in member_of.items() if s in latest]),
                finished_sql(),
            )
            .group_by(Order.store_profile_id)
        )
    ).all()
    count: dict[uuid.UUID, int] = {}
    for member, n in totals:
        count[member_of[member]] = count.get(member_of[member], 0) + n
    out = []
    for profile_id, at in latest.items():
        store = refs.get(profile_id)
        if store is None:
            continue
        link = f"/stores/{store.slug}" if store.slug else None
        out.append(NewsItem(store, "order_milestone", at, link, count=count.get(profile_id, 0)))
    return out


# ---------- HOME-7: guided tours ----------


def check_tour_key(key: str) -> str:
    if not TOUR_KEY.fullmatch(key):
        raise ValidationFailedError("invalid tour key", code="invalid_tour_key")
    return key


async def seen_tours(session: AsyncSession, user: User) -> list[str]:
    return list(
        await session.scalars(
            select(UserTour.key)
            .where(UserTour.user_id == user.id)
            .order_by(UserTour.seen_at, UserTour.key)
        )
    )


async def mark_tour_seen(session: AsyncSession, user: User, key: str) -> None:
    """The account has seen this tour. Idempotent (the first time stays). No commit."""
    await session.execute(
        insert(UserTour)
        .values(user_id=user.id, key=check_tour_key(key))
        .on_conflict_do_nothing(index_elements=["user_id", "key"])
    )


async def reset_tour(session: AsyncSession, user: User, key: str) -> None:
    """Replay: the tour counts as not seen again. Idempotent. No commit."""
    await session.execute(
        delete(UserTour).where(
            and_(UserTour.user_id == user.id, UserTour.key == check_tour_key(key))
        )
    )
