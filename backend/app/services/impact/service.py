import json
from dataclasses import asdict, dataclass, field, fields, replace
from datetime import UTC, date, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import exists, func, literal_column, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import tunis_today
from app.models.claims import Claim, ClaimEntry, ClaimOutcome
from app.models.commerce import Order
from app.models.credibility import Appeal, CredibilityEvent
from app.models.identity import IdentifierLink, Profile
from app.models.impact import LookalikeCheck, RefusalCount
from app.models.messaging import ConversationMessage
from app.models.system import Lookup
from app.models.users import UserSanction
from app.services.community.filters import ACCUSATION_BLOCKED, PHONE_BLOCKED
from app.services.public_disputes import answered_sql
from app.services.settings import get_setting

OUTCOME_CATEGORIES = ("resolved", "unanswered", "contested", "dismissed")
OTHER_TYPES = "other"
UNTYPED = "untyped"
CACHE_KEY = "impact:public:v1:{day}"
_REUSED = '$.checks[*] ? (@.code == "evidence_not_reused" && @.passed == false)'
_EDITED = '$.checks[*] ? (@.code == "no_edit_signs" && @.passed == false)'


@dataclass
class Answers:
    asked: int | None
    answered: int | None
    answered_in_time: int | None
    median_hours: float | None
    timed: int | None


@dataclass
class OutcomeRow:
    type: str
    total: int | None
    resolved: int | None
    unanswered: int | None
    contested: int | None
    dismissed: int | None


@dataclass
class Appeals:
    filed: int | None
    decided: int | None
    overturned: int | None
    upheld: int | None


@dataclass
class FastTrack:
    fast_tracked: int | None
    confirmed: int | None
    pulled_back: int | None
    waiting: int | None


@dataclass
class PublicPath:
    published_unverified: int | None
    then_verified: int | None
    pulled_back: int | None
    still_unverified: int | None


@dataclass
class Abuse:
    label_words_refused: int | None
    numbers_refused: int | None
    refused_in_messages: int | None
    reused_files: int | None
    edit_signs: int | None
    strikes: int | None
    strike_restrictions: int | None
    lookalike_checks: int | None
    pay_first_warnings: int | None


@dataclass
class Lookups:
    store_lookups: int | None
    orders: int | None
    checked_before: int | None


@dataclass
class Impact:
    since: date | None
    until: date
    min_count: int | None
    claims_filed: int | None
    answers: Answers
    outcomes: list[OutcomeRow]
    appeals: Appeals
    fast_track: FastTrack
    public_path: PublicPath
    abuse: Abuse
    lookups: Lookups
    computed_at: datetime = field(default_factory=lambda: datetime.now(UTC))


def _after(column, since: datetime | None):
    return column >= since if since is not None else literal_column("true")


async def _answers(s: AsyncSession, since: datetime | None) -> Answers:
    start = func.coalesce(
        func.least(Claim.reviewed_at, Claim.fast_tracked_at, Claim.unverified_published_at),
        Claim.created_at,
    )
    first = (
        select(func.min(ClaimEntry.created_at))
        .where(
            ClaimEntry.claim_id == Claim.id,
            ClaimEntry.role == "respondent",
            ClaimEntry.status == "visible",
        )
        .correlate(Claim)
        .scalar_subquery()
    )
    rows = (
        await s.execute(
            select(answered_sql(), first, start, Claim.response_deadline).where(
                Claim.response_deadline.is_not(None),
                Claim.status != "removed_by_moderation",
                _after(Claim.created_at, since),
            )
        )
    ).all()
    waits = sorted(
        (at - began).total_seconds() / 3600 for _, at, began, _ in rows if at is not None
    )
    median = None
    if waits:
        mid = len(waits) // 2
        median = waits[mid] if len(waits) % 2 else (waits[mid - 1] + waits[mid]) / 2
    return Answers(
        asked=len(rows),
        answered=sum(1 for answered, *_ in rows if answered),
        answered_in_time=sum(1 for _, at, _, deadline in rows if at is not None and at <= deadline),
        median_hours=round(max(median, 0.0), 1) if median is not None else None,
        timed=len(waits),
    )


async def _outcomes(s: AsyncSession, since: datetime | None, shown: int) -> list[OutcomeRow]:
    rows = (
        await s.execute(
            select(Claim.claim_type_code, ClaimOutcome.category, func.count())
            .join(ClaimOutcome, ClaimOutcome.code == Claim.outcome_code)
            .where(_after(Claim.created_at, since))
            .group_by(Claim.claim_type_code, ClaimOutcome.category)
        )
    ).all()
    by_type: dict[str, dict[str, int]] = {}
    for type_code, category, n in rows:
        cell = by_type.setdefault(type_code or UNTYPED, dict.fromkeys(OUTCOME_CATEGORIES, 0))
        if category in cell:
            cell[category] += n
    ordered = sorted(by_type.items(), key=lambda kv: (-sum(kv[1].values()), kv[0]))
    kept, rest = ordered[: max(shown, 0)], ordered[max(shown, 0) :]
    if rest:
        merged = dict.fromkeys(OUTCOME_CATEGORIES, 0)
        for _, cell in rest:
            for k, v in cell.items():
                merged[k] += v
        kept.append((OTHER_TYPES, merged))
    return [OutcomeRow(type=t, total=sum(c.values()), **c) for t, c in kept]


async def _appeals(s: AsyncSession, since: datetime | None) -> Appeals:
    row = (
        await s.execute(
            select(
                func.count(),
                func.count().filter(Appeal.status != "open"),
                func.count().filter(Appeal.status == "overturned"),
                func.count().filter(Appeal.status == "upheld"),
            ).where(_after(Appeal.created_at, since))
        )
    ).one()
    return Appeals(*row)


async def _fast_track(s: AsyncSession, since: datetime | None) -> FastTrack:
    removed = Claim.status == "removed_by_moderation"
    row = (
        await s.execute(
            select(
                func.count(),
                func.count().filter(Claim.reviewed_by.is_not(None), ~removed),
                func.count().filter(removed),
                func.count().filter(Claim.reviewed_by.is_(None), ~removed),
            ).where(Claim.fast_tracked_at.is_not(None), _after(Claim.fast_tracked_at, since))
        )
    ).one()
    return FastTrack(*row)


async def _public_path(s: AsyncSession, since: datetime | None) -> PublicPath:
    removed = Claim.status == "removed_by_moderation"
    row = (
        await s.execute(
            select(
                func.count(),
                func.count().filter(Claim.reviewed_by.is_not(None), ~removed),
                func.count().filter(removed),
                func.count().filter(Claim.reviewed_by.is_(None), ~removed),
            ).where(
                Claim.unverified_published_at.is_not(None),
                _after(Claim.unverified_published_at, since),
            )
        )
    ).one()
    return PublicPath(*row)


async def _abuse(s: AsyncSession, since: datetime | None) -> Abuse:
    rows = await s.execute(
        select(RefusalCount.code, RefusalCount.place, func.sum(RefusalCount.count))
        .where(_after(RefusalCount.day, since.date() if since is not None else None))
        .group_by(RefusalCount.code, RefusalCount.place)
    )
    refused = {(code, place): int(n) for code, place, n in rows}
    checks = (
        await s.execute(
            select(
                func.count().filter(func.jsonb_path_exists(Claim.ai_checks, text(f"'{_REUSED}'"))),
                func.count().filter(func.jsonb_path_exists(Claim.ai_checks, text(f"'{_EDITED}'"))),
            ).where(Claim.ai_checks.is_not(None), _after(Claim.created_at, since))
        )
    ).one()
    strikes = await s.scalar(
        select(func.count())
        .select_from(CredibilityEvent)
        .where(CredibilityEvent.strike_delta > 0, _after(CredibilityEvent.created_at, since))
    )
    restrictions = await s.scalar(
        select(func.count())
        .select_from(UserSanction)
        .where(UserSanction.source == "strikes", _after(UserSanction.created_at, since))
    )
    lookalikes = await s.scalar(
        select(func.count())
        .select_from(LookalikeCheck)
        .where(_after(LookalikeCheck.created_at, since))
    )
    pay_first = await s.scalar(
        select(func.count())
        .select_from(ConversationMessage)
        .where(
            ConversationMessage.pay_first.is_(True),
            _after(ConversationMessage.created_at, since),
        )
    )
    return Abuse(
        label_words_refused=sum(n for (c, _), n in refused.items() if c == ACCUSATION_BLOCKED),
        numbers_refused=sum(n for (c, _), n in refused.items() if c == PHONE_BLOCKED),
        refused_in_messages=sum(n for (_, p), n in refused.items() if p == "messages"),
        reused_files=checks[0],
        edit_signs=checks[1],
        strikes=strikes or 0,
        strike_restrictions=restrictions or 0,
        lookalike_checks=lookalikes or 0,
        pay_first_warnings=pay_first or 0,
    )


async def _lookups(s: AsyncSession, since: datetime | None) -> Lookups:
    store_lookups = await s.scalar(
        select(func.count())
        .select_from(Lookup)
        .where(Lookup.query_type == "store", _after(Lookup.created_at, since))
    )
    looked = exists(
        select(Lookup.id)
        .join(IdentifierLink, IdentifierLink.cluster_id == Lookup.result_cluster_id)
        .join(Profile, Profile.identifier_id == IdentifierLink.identifier_id)
        .where(
            Profile.id == Order.store_profile_id,
            IdentifierLink.removed_at.is_(None),
            Lookup.user_id == Order.buyer_user_id,
            Lookup.query_type == "store",
            Lookup.created_at < Order.created_at,
        )
    )
    row = (
        await s.execute(
            select(func.count(), func.count().filter(looked))
            .select_from(Order)
            .where(Order.buyer_user_id.is_not(None), _after(Order.created_at, since))
        )
    ).one()
    return Lookups(store_lookups=store_lookups or 0, orders=row[0], checked_before=row[1])


async def compute(session: AsyncSession, days: int | None = None) -> Impact:
    since = datetime.now(UTC) - timedelta(days=days) if days else None
    shown = int(await get_setting(session, "impact_claim_types_shown"))
    filed = await session.scalar(
        select(func.count())
        .select_from(Claim)
        .where(Claim.status != "removed_by_moderation", _after(Claim.created_at, since))
    )
    return Impact(
        since=since.date() if since is not None else None,
        until=tunis_today(),
        min_count=None,
        claims_filed=filed or 0,
        answers=await _answers(session, since),
        outcomes=await _outcomes(session, since, shown),
        appeals=await _appeals(session, since),
        fast_track=await _fast_track(session, since),
        public_path=await _public_path(session, since),
        abuse=await _abuse(session, since),
        lookups=await _lookups(session, since),
    )


def _small(value: Any, floor: int) -> Any:
    if isinstance(value, bool) or not isinstance(value, int):
        return value
    return value if value == 0 or value >= floor else None


def _hidden(part: Any, floor: int) -> Any:
    return replace(
        part,
        **{
            f.name: _small(getattr(part, f.name), floor)
            for f in fields(part)
            if f.name not in ("type", "median_hours")
        },
    )


def counts_only(impact: Impact, floor: int) -> Impact:
    answers = _hidden(impact.answers, floor)
    if (impact.answers.timed or 0) < floor:
        answers = replace(answers, median_hours=None)
    outcomes = [_hidden(r, floor) for r in impact.outcomes if (r.total or 0) >= floor]
    return replace(
        impact,
        min_count=floor,
        claims_filed=_small(impact.claims_filed, floor),
        answers=answers,
        outcomes=outcomes,
        appeals=_hidden(impact.appeals, floor),
        fast_track=_hidden(impact.fast_track, floor),
        public_path=_hidden(impact.public_path, floor),
        abuse=_hidden(impact.abuse, floor),
        lookups=_hidden(impact.lookups, floor),
    )


def _encode(impact: Impact) -> str:
    def plain(value: Any) -> Any:
        if isinstance(value, datetime | date):
            return value.isoformat()
        raise TypeError(type(value).__name__)

    return json.dumps(asdict(impact), default=plain)


def _decode(raw: str) -> Impact:
    x = json.loads(raw)
    return Impact(
        since=date.fromisoformat(x["since"]) if x["since"] else None,
        until=date.fromisoformat(x["until"]),
        min_count=x["min_count"],
        claims_filed=x["claims_filed"],
        answers=Answers(**x["answers"]),
        outcomes=[OutcomeRow(**r) for r in x["outcomes"]],
        appeals=Appeals(**x["appeals"]),
        fast_track=FastTrack(**x["fast_track"]),
        public_path=PublicPath(**x["public_path"]),
        abuse=Abuse(**x["abuse"]),
        lookups=Lookups(**x["lookups"]),
        computed_at=datetime.fromisoformat(x["computed_at"]),
    )


async def transparency(session: AsyncSession, redis: Redis) -> Impact:
    key = CACHE_KEY.format(day=tunis_today().isoformat())
    cached = await redis.get(key)
    if cached:
        try:
            return _decode(cached)
        except (ValueError, KeyError, TypeError):
            pass
    floor = max(int(await get_setting(session, "transparency_min_count")), 1)
    result = counts_only(await compute(session), floor)
    ttl = max(int(await get_setting(session, "transparency_cache_seconds")), 1)
    await redis.set(key, _encode(result), ex=ttl)
    return result
