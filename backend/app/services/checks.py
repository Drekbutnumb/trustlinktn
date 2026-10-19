import secrets
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError
from app.core.rate_limit import hit
from app.models.checks import StoreCheck, StoreShareCode
from app.models.community import StoreFollow
from app.models.identity import Profile
from app.models.users import User
from app.services.commerce_facts import StoreCommerce
from app.services.identity.profile_url import ParsedPhoneLink, parse_profile_url
from app.services.image_match import PhotoFacts
from app.services.lookup import (
    LookupService,
    NotAStoreError,
    SideFacts,
    StoreFacts,
    StoreOverview,
    looks_like_number,
)
from app.services.public_disputes import PublicDisputes, StoreCounts
from app.services.settings import get_setting

CHANGE_KINDS = (
    "new_reports",
    "new_under_review",
    "answered",
    "settled",
    "new_orders",
    "tier_changed",
)
SUMMARY_CODES = (
    "reviewed_claims",
    "under_review",
    "public_disputes",
    "answered",
    "settled",
    "confirmed_orders",
    "photos_elsewhere",
)
_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
_CODE_MIN, _CODE_MAX = 6, 16


@dataclass(frozen=True)
class Snapshot:
    tier: str = "no_reports"
    reviewed_claims: int = 0
    under_review: int = 0
    public_disputes: int = 0
    answered: int = 0
    settled: int = 0
    confirmed_orders: int = 0
    photos_elsewhere: int = 0

    def to_json(self) -> dict:
        return {"tier": self.tier, **{code: getattr(self, code) for code in SUMMARY_CODES}}

    @classmethod
    def from_json(cls, data: dict | None) -> "Snapshot":
        data = data or {}
        counts = {c: int(data.get(c) or 0) for c in SUMMARY_CODES}
        return cls(tier=str(data.get("tier") or "no_reports"), **counts)

    def summary(self) -> list[tuple[str, int]]:
        return [(c, getattr(self, c)) for c in SUMMARY_CODES if getattr(self, c)]


@dataclass
class Change:
    kind: str
    n: int


@dataclass
class SinceLastCheck:
    checked_at: datetime
    changes: list[Change]


def snapshot_of(
    claims: SideFacts,
    store: StoreFacts,
    photos: PhotoFacts,
    commerce: StoreCommerce,
    counts: StoreCounts,
) -> Snapshot:
    return Snapshot(
        tier=claims.tier,
        reviewed_claims=claims.reviewed_total,
        under_review=claims.under_review + claims.under_final_review,
        public_disputes=counts.public_disputes,
        answered=store.answered,
        settled=store.settled,
        confirmed_orders=commerce.orders_delivered_confirmed,
        photos_elsewhere=photos.also_on_other_stores,
    )


def changes_between(old: Snapshot, new: Snapshot) -> list[Change]:
    pairs = (
        ("new_reports", old.reviewed_claims, new.reviewed_claims),
        ("new_under_review", old.under_review, new.under_review),
        ("answered", old.answered, new.answered),
        ("settled", old.settled, new.settled),
        ("new_orders", old.confirmed_orders, new.confirmed_orders),
    )
    changes = [Change(kind, after - before) for kind, before, after in pairs if after > before]
    if old.tier != new.tier:
        changes.append(Change("tier_changed", 1))
    return changes


@dataclass
class StoreRef:
    profile_id: uuid.UUID | None
    name: str
    url: str
    platform: str | None
    handle: str | None
    verified: bool
    verification_kind: str | None


@dataclass
class Check:
    id: uuid.UUID | None
    store: StoreRef
    tier: str
    summary: list[tuple[str, int]]
    checked_at: datetime | None
    changes: list[Change]


@dataclass
class MyChecks:
    followed: list[Check] = field(default_factory=list)
    recent: list[Check] = field(default_factory=list)


@dataclass
class SharedCode:
    code: str
    url: str


@dataclass
class SharedCounts:
    public_disputes: int
    resolved: int
    unanswered: int
    confirmed_orders: int


@dataclass
class SharedReport:
    store: StoreRef
    tier: str
    counts: SharedCounts
    as_of: datetime


def _store_ref(over: StoreOverview) -> StoreRef:
    p, facts = over.profile, over.store
    return StoreRef(
        profile_id=p.id,
        name=facts.name or p.current_handle or p.url,
        url=p.url,
        platform=p.platform_code,
        handle=p.current_handle,
        verified=facts.owner_verified,
        verification_kind=facts.verification_kind,
    )


class ChecksService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.lookup = LookupService(session, redis, crypto)

    async def _snapshot(self, over: StoreOverview) -> Snapshot:
        disputes = PublicDisputes(self.s, self.crypto)
        counts = await disputes.store_counts(await disputes.store_identifiers(over.profile))
        return snapshot_of(over.claims, over.store, over.photos, over.commerce, counts)

    async def record(
        self,
        user: User,
        profile_id: uuid.UUID,
        claims: SideFacts,
        store: StoreFacts,
        photos: PhotoFacts,
        commerce: StoreCommerce,
    ) -> SinceLastCheck | None:
        profile = await self.s.get_one(Profile, profile_id)
        disputes = PublicDisputes(self.s, self.crypto)
        counts = await disputes.store_counts(await disputes.store_identifiers(profile))
        now = snapshot_of(claims, store, photos, commerce, counts)
        before = await self._live(user.id, profile_id)
        since = None
        if before is not None:
            since = SinceLastCheck(
                before.checked_at, changes_between(Snapshot.from_json(before.snapshot), now)
            )
        stamp = datetime.now(UTC)
        insert_stmt = insert(StoreCheck).values(
            user_id=user.id, profile_id=profile_id, snapshot=now.to_json(), checked_at=stamp
        )
        await self.s.execute(
            insert_stmt.on_conflict_do_update(
                index_elements=["user_id", "profile_id"],
                index_where=StoreCheck.removed_at.is_(None),
                set_={
                    "previous_snapshot": StoreCheck.__table__.c.snapshot,
                    "previous_checked_at": StoreCheck.__table__.c.checked_at,
                    "snapshot": insert_stmt.excluded.snapshot,
                    "checked_at": insert_stmt.excluded.checked_at,
                },
            )
        )
        await self.s.flush()
        return since

    async def _live(self, user_id: uuid.UUID, profile_id: uuid.UUID) -> StoreCheck | None:
        return await self.s.scalar(
            select(StoreCheck)
            .where(
                StoreCheck.user_id == user_id,
                StoreCheck.profile_id == profile_id,
                StoreCheck.removed_at.is_(None),
            )
            .execution_options(populate_existing=True)
        )

    async def my_checks(self, user: User) -> MyChecks:
        followed_max = max(1, int(await get_setting(self.s, "my_checks_followed_max")))
        recent_max = max(1, int(await get_setting(self.s, "my_checks_recent_max")))
        follows = list(
            (
                await self.s.execute(
                    select(StoreFollow.profile_id)
                    .where(StoreFollow.user_id == user.id)
                    .order_by(StoreFollow.created_at.desc(), StoreFollow.id.desc())
                )
            ).scalars()
        )
        rows = {
            c.profile_id: c
            for c in await self.s.scalars(
                select(StoreCheck)
                .where(StoreCheck.user_id == user.id, StoreCheck.removed_at.is_(None))
                .execution_options(populate_existing=True)
            )
        }
        out = MyChecks()
        for profile_id in follows[:followed_max]:
            profile = await self.s.get(Profile, profile_id)
            if profile is None:
                continue
            out.followed.append(await self._check(profile, rows.get(profile_id)))
        followed = set(follows)
        newest = sorted(
            (c for c in rows.values() if c.profile_id not in followed),
            key=lambda c: (c.checked_at, c.id),
            reverse=True,
        )
        for row in newest:
            if len(out.recent) >= recent_max:
                break
            profile = await self.s.get(Profile, row.profile_id)
            if profile is None:
                continue
            check = await self._check(profile, row, public_only=True)
            if check is not None:
                out.recent.append(check)
        return out

    async def _check(self, profile: Profile, row: StoreCheck | None, public_only: bool = False):
        over = await self.lookup.store_overview(profile)
        if public_only and not over.public:
            return None
        now = await self._snapshot(over)
        changes = []
        if row is not None:
            changes = changes_between(Snapshot.from_json(row.snapshot), now)
        return Check(
            id=row.id if row else None,
            store=_store_ref(over),
            tier=now.tier,
            summary=now.summary(),
            checked_at=row.checked_at if row else None,
            changes=changes,
        )

    async def forget(self, user: User, check_id: uuid.UUID) -> None:
        row = await self.s.get(StoreCheck, check_id)
        if row is None or row.user_id != user.id or row.removed_at is not None:
            raise NotFoundError("check not found", code="check_not_found")
        row.removed_at = datetime.now(UTC)
        await self.s.flush()

    async def share(self, q: str, *, ip: str | None) -> SharedCode:
        if looks_like_number(q):
            raise NotAStoreError("a phone number or a wallet is not a store link")
        limit = int(await get_setting(self.s, "check_share_per_ip_per_hour"))
        if ip:
            await hit(self.redis, f"share:{self.crypto.hmac('ip', ip).hex()[:32]}", limit, 3600)
        parsed = parse_profile_url(q)
        if isinstance(parsed, ParsedPhoneLink):
            raise NotAStoreError("a WhatsApp link is a phone number, not a store")
        ident_id = await self.lookup._identifier_id(
            self.crypto.hmac("profile", parsed.key), "profile"
        )
        profile = (
            await self.s.scalar(select(Profile).where(Profile.identifier_id == ident_id))
            if ident_id
            else None
        )
        if profile is None or not (await self.lookup.store_overview(profile)).public:
            raise NotFoundError("no public report on this store", code="store_unknown")
        code = await self._code_for(profile.id)
        base = get_settings().public_base_url.rstrip("/")
        return SharedCode(code, f"{base}/check/s/{code}")

    async def _code_for(self, profile_id: uuid.UUID) -> str:
        length = min(
            max(int(await get_setting(self.s, "check_share_code_length")), _CODE_MIN), _CODE_MAX
        )
        for _ in range(10):
            existing = await self.s.scalar(
                select(StoreShareCode.code).where(StoreShareCode.profile_id == profile_id)
            )
            if existing:
                return existing
            code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(length))
            try:
                async with self.s.begin_nested():
                    self.s.add(StoreShareCode(profile_id=profile_id, code=code))
            except IntegrityError:
                continue
            return code
        raise RuntimeError("could not make a share code")

    async def shared(self, code: str, *, ip: str | None) -> SharedReport:
        limit = int(await get_setting(self.s, "card_checks_per_ip_per_hour"))
        if ip:
            await hit(self.redis, f"sharepage:{self.crypto.hmac('ip', ip).hex()[:32]}", limit, 3600)
        profile_id = await self.s.scalar(
            select(StoreShareCode.profile_id).where(StoreShareCode.code == code.strip().lower())
        )
        profile = await self.s.get(Profile, profile_id) if profile_id else None
        if profile is None:
            raise NotFoundError("report not found")
        over = await self.lookup.store_overview(profile)
        if not over.public:
            raise NotFoundError("report not found")
        disputes = PublicDisputes(self.s, self.crypto)
        counts = await disputes.store_counts(await disputes.store_identifiers(profile))
        return SharedReport(
            store=_store_ref(over),
            tier=over.claims.tier,
            counts=SharedCounts(
                public_disputes=counts.public_disputes,
                resolved=counts.resolved,
                unanswered=counts.unanswered,
                confirmed_orders=over.commerce.orders_delivered_confirmed,
            ),
            as_of=datetime.now(UTC),
        )
