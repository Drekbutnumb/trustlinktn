"""The home's Litiges side, the platform's part (build map section 3, HOME-3, HOME-4, HOME-7):
the week's counts on the platform, what changed at the stores a reader follows, and the guided
tours an account has seen. The reader's own part is services/home.py.

Counts only and public facts: nothing here lists a person, a number, a buyer or a delivery agent.
Store news reads the public projection's rules (services/public_disputes.py): listed disputes
only, so a private, pulled-back or dismissed claim never shows.
"""

import json
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

from redis.asyncio import Redis
from sqlalchemy import and_, delete, func, literal_column, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import ValidationFailedError
from app.core.tz import TIMEZONE, TUNIS, tunis_today
from app.models.claims import Claim, ClaimEntry, ClaimOutcome
from app.models.community import StoreFollow
from app.models.home import UserTour
from app.models.identity import Profile
from app.models.users import User
from app.services.home import StoreRef, store_refs
from app.services.public_disputes import PublicDisputes, activity_sql, listed_sql, published_at
from app.services.settings import get_setting

WEEK_DAYS = 7
WEEK_CACHE_KEY = "home:week:v1:{day}"  # the version is in the key: change the shape, bump it
NEWS_KINDS = ("dispute_new", "dispute_answered", "dispute_resolved", "dispute_decided")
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
class NewsItem:
    store: StoreRef
    kind: str  # dispute_new | dispute_answered | dispute_resolved | dispute_decided
    case_number: str
    at: datetime


async def store_news(
    session: AsyncSession, crypto: IdentifierCrypto, user: User, days: int
) -> list[NewsItem]:
    """What moved in the last `days` days on the public disputes of the stores the reader
    follows, newest first: a dispute went public, the store answered, both sides settled, a
    moderator decided. The store, the code and the time: the thread has the rest."""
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
    disputes = PublicDisputes(session, crypto)
    store_of: dict[uuid.UUID, uuid.UUID] = {}  # a store's identifiers (earlier names too) -> it
    for profile in await session.scalars(select(Profile).where(Profile.id.in_(followed))):
        for identifier_id in await disputes.store_identifiers(profile):
            store_of.setdefault(identifier_id, profile.id)
    since = datetime.now(UTC) - timedelta(days=days)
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
    refs = await store_refs(session, set(store_of.values()))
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
    events = [e for e in events if e[0] >= since]
    events.sort(key=lambda e: e[0], reverse=True)
    out = []
    for at, kind, c in events[:limit]:
        store = refs.get(store_of[c.target_identifier_id])
        if store is not None and c.case_number:
            out.append(NewsItem(store, kind, c.case_number, at))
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
