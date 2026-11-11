import re
import secrets
import uuid
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from typing import TYPE_CHECKING

from redis.asyncio import Redis
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError
from app.core.rate_limit import hit
from app.models.claims import Claim, ClaimOutcome
from app.models.commerce import Carrier
from app.models.community import StoreFollow
from app.models.credibility import TrustScore
from app.models.identity import (
    Identifier,
    IdentifierEdge,
    IdentifierLink,
    Profile,
    ProfileHandleHistory,
)
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.system import Lookup
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.business_phone import BusinessPhoneService
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.profile_url import ParsedPhoneLink, ParsedProfile, parse_profile_url
from app.services.identity.service import IdentityService
from app.services.image_match import PhotoFacts, photo_facts, profiles_photo_facts
from app.services.listing_seller.service import ListingSellerService, SellerFound
from app.services.lookalike.service import LookalikeMatch, find_lookalikes, record_checks
from app.services.parties import holder_grace, number_held_since
from app.services.permissions import can_check_buyers, is_staff
from app.services.public_disputes import (
    PublicDisputes,
    StoreCounts,
    answered_sql,
    listed_sql,
    public_kind_sql,
    public_state,
    published_at,
)
from app.services.sanctions import active_kinds
from app.services.settings import get_setting
from app.services.trust_score import SIDES, TrustScoreService

if TYPE_CHECKING:
    from app.services.checks import SinceLastCheck


class AuthRequiredError(AppError):
    status_code = 401
    code = "auth_required"


class NotAStoreError(AppError):
    status_code = 400
    code = "not_a_store"


_NUMBER = re.compile(r"[+\d\s().\-]+")
_WALLET = re.compile(r"[a-z0-9_\-]{2,32}[\s:]+[+\d\s().\-]{6,}", re.IGNORECASE)


def looks_like_number(text: str) -> bool:
    text = text.strip()
    digits = sum(ch.isdigit() for ch in text)
    return digits >= 6 and bool(_NUMBER.fullmatch(text) or _WALLET.fullmatch(text))


def moderator_reviewed():
    return or_(
        and_(Claim.fast_tracked_at.is_(None), Claim.unverified_published_at.is_(None)),
        Claim.reviewed_by.is_not(None),
    )


@dataclass
class SideFacts:
    under_review: int = 0
    under_review_by_type: dict[str, int] = field(default_factory=dict)
    under_final_review: int = 0
    under_final_review_by_type: dict[str, int] = field(default_factory=dict)
    reviewed_total: int = 0
    by_type: dict[str, int] = field(default_factory=dict)
    by_status: dict[str, int] = field(default_factory=dict)
    by_outcome: dict[str, int] = field(default_factory=dict)
    tier: str = "no_reports"


OWNER_LINKED = "owner_linked"
_UNREVIEWED_TIERS = ("no_reports", "under_review", "under_final_review")


def _fact_columns() -> tuple:
    final_review = (Claim.fast_tracked_at.is_not(None) & Claim.reviewed_by.is_(None)).label(
        "final_review"
    )
    unverified = (
        Claim.unverified_published_at.is_not(None)
        & Claim.fast_tracked_at.is_(None)
        & Claim.reviewed_by.is_(None)
    ).label("unverified")
    return (
        Claim.claim_type_code,
        Claim.status,
        Claim.visibility,
        Claim.outcome_code,
        final_review,
        unverified,
    )


def _published(direction: str) -> tuple:
    return (
        Claim.direction == direction,
        Claim.visibility.in_(("pending_public", "public")),
        Claim.status != "removed_by_moderation",
    )


def _side_facts(rows: Iterable) -> SideFacts:
    facts = SideFacts()
    n: dict[str, Counter[str]] = {
        k: Counter() for k in ("type", "status", "outcome", "pending", "final")
    }
    for type_code, status, visibility, outcome, in_final_review, new in rows:
        if (visibility == "pending_public" and status == "submitted") or (
            visibility == "public" and new
        ):
            facts.under_review += 1
            n["pending"][type_code or "unclassified"] += 1
        elif visibility == "public" and in_final_review:
            facts.under_final_review += 1
            n["final"][type_code or "unclassified"] += 1
        elif visibility == "public":
            facts.reviewed_total += 1
            n["type"][type_code or "unclassified"] += 1
            n["status"][status] += 1
            if outcome:
                n["outcome"][outcome] += 1
    facts.by_type, facts.by_status = dict(n["type"]), dict(n["status"])
    facts.by_outcome = dict(n["outcome"])
    facts.under_review_by_type = dict(n["pending"])
    facts.under_final_review_by_type = dict(n["final"])
    return facts


def _unreviewed_tier(facts: SideFacts) -> str:
    if facts.under_final_review:
        return "under_final_review"
    return "under_review" if facts.under_review else "no_reports"


@dataclass
class BuyerReportItem:
    month: str
    type: str
    status: str
    outcome: str | None
    buyer_replied: bool


@dataclass
class BuyerReport:
    reported: bool
    total: int
    distinct_reporters: int
    items: list[BuyerReportItem]
    watermark: str
    tier: str = "no_reports"
    orders_delivered_confirmed: int = 0
    stores_delivered: int = 0


@dataclass
class StoreFacts:
    owner_verified: bool = False
    verification_kind: str | None = None
    verified_since: datetime | None = None
    first_seen: datetime | None = None
    current_handle: str | None = None
    previous_handles: list[str] = field(default_factory=list)
    business_phone: str | None = None
    reviewed_claims: int = 0
    answered: int = 0
    settled: int = 0
    profile_id: uuid.UUID | None = None
    name: str | None = None
    handles_seen: list[tuple[str, datetime]] = field(default_factory=list)


@dataclass
class ReportRow:
    type: str | None
    state: str
    status: str
    outcome: str | None
    month: str
    case_number: str | None


@dataclass
class TimelineEvent:
    kind: str
    at: datetime
    values: dict[str, str] = field(default_factory=dict)


@dataclass
class UnresolvedLink:
    reason: str
    platform: str
    listing: bool


@dataclass
class _Target:
    parsed: ParsedProfile
    ident_id: uuid.UUID | None
    resolved_from: SellerFound | None = None
    unresolved: UnresolvedLink | None = None


@dataclass
class CarrierSummary:
    code: str
    name: str
    website: str | None
    claims: SideFacts
    stats: "CarrierStats"


@dataclass
class LookupResult:
    kind: str
    display: str
    seller_side: SideFacts
    buyer_side: SideFacts | None
    is_self: bool = False
    buyer_report: BuyerReport | None = None
    photos: PhotoFacts | None = None
    commerce: "StoreCommerce | None" = None
    delivery_side: SideFacts | None = None
    delivery_report: BuyerReport | None = None
    delivery_stats: "CarrierStats | None" = None
    store: StoreFacts | None = None
    link_unresolved: bool = False
    unresolved: UnresolvedLink | None = None
    resolved_from: SellerFound | None = None
    reports: list[ReportRow] = field(default_factory=list)
    timeline: list[TimelineEvent] = field(default_factory=list)
    since_last_check: "SinceLastCheck | None" = None
    viewer_following: bool | None = None
    lookalikes: list[LookalikeMatch] = field(default_factory=list)
    before_you: "BeforeYou | None" = None


@dataclass
class BeforeYou:
    count: int
    since: date


@dataclass
class StoreOverview:
    profile: Profile
    claims: SideFacts
    store: StoreFacts
    photos: PhotoFacts
    commerce: "StoreCommerce"

    @property
    def public(self) -> bool:
        return self.store.profile_id is not None


@dataclass
class BriefStore:
    profile_id: uuid.UUID
    name: str
    slug: str | None
    platform: str | None
    verified: bool
    verification_kind: str | None


@dataclass
class StoreBrief:
    known: bool
    store: BriefStore | None
    tier: str
    facts: StoreCounts
    link_unresolved: bool = False
    unresolved: UnresolvedLink | None = None
    resolved_from: SellerFound | None = None


@dataclass
class _ReportClaim:
    claim: Claim
    state: str
    listed: bool
    category: str | None
    set_by: str | None


_EVENT_ORDER = (
    "first_seen",
    "owner_verified",
    "name_change",
    "first_report",
    "first_public_dispute",
    "resolved",
    "decided",
)


def _month_start(day: date) -> datetime:
    return datetime(day.year, day.month, 1, tzinfo=UTC)


def _timeline(
    items: list[_ReportClaim], store: StoreFacts | None, limit: int
) -> list[TimelineEvent]:
    events: list[TimelineEvent] = []
    if store is not None:
        if store.first_seen is not None:
            events.append(TimelineEvent("first_seen", store.first_seen))
        if store.owner_verified and store.verified_since is not None:
            values = {"kind": store.verification_kind} if store.verification_kind else {}
            events.append(TimelineEvent("owner_verified", store.verified_since, values))
        for (before, _), (after, seen) in zip(
            store.handles_seen, store.handles_seen[1:], strict=False
        ):
            events.append(TimelineEvent("name_change", seen, {"from": before, "to": after}))
    reviewed = [i for i in items if i.state == "verified"]
    if reviewed:
        first = min(reviewed, key=lambda i: (i.claim.incident_date, i.claim.created_at))
        day = first.claim.incident_date
        events.append(
            TimelineEvent("first_report", _month_start(day), {"month": day.strftime("%Y-%m")})
        )
    public = [i for i in items if i.listed and i.claim.case_number]
    if public:
        first = min(public, key=lambda i: published_at(i.claim))
        events.append(
            TimelineEvent(
                "first_public_dispute",
                published_at(first.claim),
                {"case_number": first.claim.case_number or ""},
            )
        )

    def outcome_event(kind: str, i: _ReportClaim) -> TimelineEvent:
        claim = i.claim
        at = (claim.outcome_set_at or claim.resolved_at or claim.updated_at).astimezone(UTC)
        values = {"outcome": claim.outcome_code or ""}
        if i.listed and claim.case_number:
            values["case_number"] = claim.case_number
        else:
            at = _month_start(at.date())
        return TimelineEvent(kind, at, values)

    def newest(kind: str, picked: list[_ReportClaim]) -> list[TimelineEvent]:
        found = [outcome_event(kind, i) for i in picked]
        return sorted(found, key=lambda e: e.at, reverse=True)[:limit]

    events += newest("resolved", [i for i in items if i.category == "resolved"])
    events += newest(
        "decided", [i for i in items if i.set_by == "moderator" and i.category != "resolved"]
    )
    events.sort(key=lambda e: (e.at, _EVENT_ORDER.index(e.kind)))
    return events


class LookupService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)

    async def store(self, url: str, *, user: User | None, ip: str | None) -> LookupResult:
        limit = await get_setting(self.s, "store_lookups_per_ip_per_hour")
        if ip:
            await hit(
                self.redis, f"lookup:store:{self.crypto.hmac('ip', ip).hex()[:32]}", limit, 3600
            )
        parsed = parse_profile_url(url)
        if isinstance(parsed, ParsedPhoneLink):
            raise AuthRequiredError("sign in to look up phone numbers")

        value_hmac = self.crypto.hmac("profile", parsed.key)
        target = await self._target(parsed, await self._identifier_id(value_hmac, "profile"))
        ident_id = target.ident_id
        cluster_id = await self.identity.cluster_id_of(ident_id) if ident_id else None
        facts = await self._facts(cluster_id, "buyer_to_seller")
        photos = await photo_facts(self.s, cluster_id)
        commerce = await store_commerce(self.s, self.crypto, cluster_id)
        store = await self._store_facts(ident_id, cluster_id, facts, photos, commerce)
        reports, timeline = await self._reports(cluster_id, "buyer_to_seller", store=store)
        lookalikes = await self._lookalikes(target, store)
        await self._log(user, "store", value_hmac, cluster_id, "seller_check", ip)
        since = following = None
        if user is not None and store.profile_id is not None:
            from app.services.checks import ChecksService

            since = await ChecksService(self.s, self.redis, self.crypto).record(
                user, store.profile_id, facts, store, photos, commerce
            )
            following = await self._follows(user, store.profile_id)
        return LookupResult(
            "store",
            target.parsed.display,
            facts,
            None,
            photos=photos,
            commerce=commerce,
            store=store,
            link_unresolved=target.unresolved is not None,
            unresolved=target.unresolved,
            resolved_from=target.resolved_from,
            reports=reports,
            timeline=timeline,
            since_last_check=since,
            viewer_following=following,
            lookalikes=lookalikes,
        )

    async def _lookalikes(self, target: _Target, store: StoreFacts) -> list[LookalikeMatch]:
        if store.owner_verified or target.unresolved is not None:
            return []
        matches = await find_lookalikes(
            self.s,
            [target.parsed.handle, store.current_handle, store.name],
            identifier_id=target.ident_id,
        )
        await record_checks(
            self.s,
            matches,
            page_hmac=self.crypto.hmac("profile", target.parsed.key),
            page_profile_id=store.profile_id,
            source="lookup",
        )
        return matches

    async def _follows(self, user: User, profile_id: uuid.UUID) -> bool:
        return (
            await self.s.scalar(
                select(StoreFollow.id).where(
                    StoreFollow.user_id == user.id, StoreFollow.profile_id == profile_id
                )
            )
            is not None
        )

    async def store_overview(self, profile: Profile) -> "StoreOverview":
        cluster_id = await self.identity.cluster_id_of(profile.identifier_id)
        claims = await self._facts(cluster_id, "buyer_to_seller")
        photos = await photo_facts(self.s, cluster_id)
        commerce = await store_commerce(self.s, self.crypto, cluster_id)
        store = await self._store_facts(profile.identifier_id, cluster_id, claims, photos, commerce)
        return StoreOverview(profile, claims, store, photos, commerce)

    async def store_brief(self, q: str, *, user: User | None, ip: str | None) -> StoreBrief:
        if looks_like_number(q):
            raise NotAStoreError("a phone number or a wallet is not a store link")
        limit = await get_setting(self.s, "store_lookups_per_ip_per_hour")
        if ip:
            await hit(
                self.redis, f"lookup:store:{self.crypto.hmac('ip', ip).hex()[:32]}", limit, 3600
            )
        parsed = parse_profile_url(q)
        if isinstance(parsed, ParsedPhoneLink):
            raise NotAStoreError("a WhatsApp link is a phone number, not a store")
        value_hmac = self.crypto.hmac("profile", parsed.key)
        target = await self._target(parsed, await self._identifier_id(value_hmac, "profile"))
        ident_id = target.ident_id
        cluster_id = await self.identity.cluster_id_of(ident_id) if ident_id else None
        await self._log(user, "store", value_hmac, cluster_id, "seller_check", ip)
        profile = (
            await self.s.scalar(select(Profile).where(Profile.identifier_id == ident_id))
            if ident_id
            else None
        )
        link = {
            "link_unresolved": target.unresolved is not None,
            "unresolved": target.unresolved,
            "resolved_from": target.resolved_from,
        }
        if profile is None:
            return StoreBrief(False, None, "no_reports", StoreCounts(), **link)
        tier = (await self._facts(cluster_id, "buyer_to_seller")).tier
        disputes = PublicDisputes(self.s, self.crypto)
        counts = await disputes.store_counts(await disputes.store_identifiers(profile))
        group = [p.id for p in await self._same_account_profiles(profile)]
        verified = (
            await self.s.execute(
                select(OwnershipPeriod.verification_kind)
                .where(
                    OwnershipPeriod.profile_id.in_(group),
                    OwnershipPeriod.ended_at.is_(None),
                    OwnershipPeriod.valid_until > datetime.now(UTC),
                )
                .order_by(OwnershipPeriod.started_at)
                .limit(1)
            )
        ).scalar_one_or_none()
        known = verified is not None or counts.public_disputes > 0 or tier != "no_reports"
        if not known:
            return StoreBrief(False, None, "no_reports", StoreCounts(), **link)
        details = await self.s.get(StoreDetails, profile.id)
        store = BriefStore(
            profile_id=profile.id,
            name=(details.name if details and details.name else None)
            or profile.current_handle
            or profile.url,
            slug=details.slug if details else None,
            platform=profile.platform_code,
            verified=verified is not None,
            verification_kind=verified,
        )
        return StoreBrief(True, store, tier, counts, **link)

    async def carriers(self) -> list[CarrierSummary]:
        out = []
        carriers = await self.s.scalars(
            select(Carrier).where(Carrier.active).order_by(Carrier.name)
        )
        carriers = list(carriers)
        stats = await carriers_stats(self.s, [c.code for c in carriers])
        hmacs = {self.crypto.hmac("carrier", c.code): c.code for c in carriers}
        clusters: dict[str, uuid.UUID] = {}
        if hmacs:
            rows = await self.s.execute(
                select(Identifier.value_hmac, IdentifierLink.cluster_id)
                .join(IdentifierLink, IdentifierLink.identifier_id == Identifier.id)
                .where(
                    Identifier.type_code == "carrier",
                    Identifier.value_hmac.in_(list(hmacs)),
                    Identifier.deleted_at.is_(None),
                    IdentifierLink.removed_at.is_(None),
                )
            )
            clusters = {hmacs[bytes(h)]: cid for h, cid in rows}
        facts = await self.side_facts_many(clusters.values(), "to_delivery")
        for carrier in carriers:
            cid = clusters.get(carrier.code)
            out.append(
                CarrierSummary(
                    carrier.code,
                    carrier.name,
                    carrier.website,
                    facts.get(cid, SideFacts()) if cid else SideFacts(),
                    stats[carrier.code],
                )
            )
        return out

    async def carrier(self, code: str, *, user: User | None, ip: str | None) -> LookupResult:
        limit = await get_setting(self.s, "store_lookups_per_ip_per_hour")
        if ip:
            await hit(
                self.redis, f"lookup:store:{self.crypto.hmac('ip', ip).hex()[:32]}", limit, 3600
            )
        carrier = await self.s.get(Carrier, code.strip().lower())
        if carrier is None or not carrier.active:
            raise NotFoundError("unknown delivery company")
        value_hmac = self.crypto.hmac("carrier", carrier.code)
        cluster_id = await self._cluster_for(value_hmac, "carrier")
        facts = await self._facts(cluster_id, "to_delivery")
        reports, timeline = await self._reports(cluster_id, "to_delivery", carrier=True)
        await self._log(user, "carrier", value_hmac, cluster_id, "carrier_check", ip)
        return LookupResult(
            "carrier",
            carrier.name,
            SideFacts(),
            None,
            delivery_side=facts,
            delivery_stats=await carrier_stats(self.s, carrier.code),
            reports=reports,
            timeline=timeline,
        )

    async def phone(self, raw: str, *, user: User, ip: str | None) -> LookupResult:
        phone = normalize_phone(raw)
        value_hmac = self.crypto.hmac("phone", phone)
        is_self = await self._is_own_number(user, value_hmac)
        if not is_self and "lookups_suspended" in await active_kinds(self.s, user.id):
            raise ForbiddenError("lookups are suspended on your account", code="lookups_suspended")
        if not is_self:
            limit = await get_setting(self.s, "phone_lookups_per_user_per_day")
            await hit(self.redis, f"lookup:phone:{user.id}", limit, 86_400)

        ident_id = await self._identifier_id(value_hmac, "phone")
        cluster_id = await self.identity.cluster_id_of(ident_id) if ident_id else None
        part = await self._own_part(ident_id, cluster_id)
        seller_side = await self._number_facts(cluster_id, part, "buyer_to_seller")
        buyer_side, buyer_report = None, None
        delivery_side, delivery_report = None, None
        watermark = None
        if is_self or is_staff(user):
            buyer_side = await self._number_facts(cluster_id, part, "seller_to_buyer")
            delivery_side = await self._number_facts(cluster_id, part, "to_delivery")
        elif await can_check_buyers(self.s, user):
            watermark = secrets.token_hex(4).upper()
            buyer_report = await self._buyer_report(cluster_id, watermark, part=part)
            delivery_report = await self._buyer_report(
                cluster_id, watermark, "to_delivery", part=part
            )

        if is_self:
            purpose = "self_check"
        elif buyer_side is not None or buyer_report is not None:
            purpose = "buyer_check"
        else:
            purpose = "seller_check"
        await self._log(user, "phone", value_hmac, cluster_id, purpose, ip, watermark)
        if part is None:
            photos = await photo_facts(self.s, cluster_id)
            commerce = await store_commerce(self.s, self.crypto, cluster_id)
        else:
            pages = list(
                await self.s.scalars(select(Profile.id).where(Profile.identifier_id.in_(part)))
            )
            photos = await profiles_photo_facts(self.s, pages)
            commerce = await profiles_commerce(self.s, self.crypto, pages)
        return LookupResult(
            "phone",
            mask_phone(phone),
            seller_side,
            buyer_side,
            is_self,
            buyer_report,
            photos=photos,
            commerce=commerce,
            delivery_side=delivery_side,
            delivery_report=delivery_report,
            before_you=await self.before_you(user) if is_self else None,
        )

    async def before_you(self, user: User) -> BeforeYou:
        since = number_held_since(user)
        cutoff = since - await holder_grace(self.s)
        count = await self.s.scalar(
            select(func.count())
            .select_from(Claim)
            .where(
                Claim.target_identifier_id == user.phone_identifier_id,
                Claim.created_at < cutoff,
                Claim.visibility.in_(("pending_public", "public")),
                Claim.status != "removed_by_moderation",
            )
        )
        return BeforeYou(int(count or 0), since.date())

    async def _target(self, parsed: ParsedProfile, ident_id: uuid.UUID | None) -> _Target:
        if not parsed.needs_resolution:
            return _Target(parsed, ident_id)
        if ident_id is not None and await self._on_record(ident_id):
            return _Target(parsed, ident_id)
        listings = ListingSellerService(self.s, self.redis, self.crypto)
        resolution = await listings.resolve(parsed)
        found = resolution.found
        if found is None:
            listing = parsed.listing_id is not None or "/marketplace/item/" in parsed.url
            why = UnresolvedLink(resolution.reason or "not_read", parsed.platform, listing)
            return _Target(parsed, ident_id, unresolved=why)
        seller = found.seller
        if ident_id is not None:
            seller_id = await listings.suggest_edge(ident_id, found)
        else:
            seller_hmac = self.crypto.hmac("profile", seller.key)
            seller_id = await self._identifier_id(seller_hmac, "profile")
        return _Target(seller, seller_id, resolved_from=found)

    async def _on_record(self, ident_id: uuid.UUID) -> bool:
        cluster_id = await self.identity.cluster_id_of(ident_id)
        members = await self.s.scalar(
            select(func.count())
            .select_from(IdentifierLink)
            .where(IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None))
        )
        if (members or 0) > 1:
            return True
        facts = await self._facts(cluster_id, "buyer_to_seller")
        return bool(facts.reviewed_total or facts.under_review or facts.under_final_review)

    async def _is_own_number(self, user: User, value_hmac: bytes) -> bool:
        own = await self.s.scalar(
            select(Identifier.value_hmac).where(Identifier.id == user.phone_identifier_id)
        )
        return own == value_hmac

    async def _identifier_id(self, value_hmac: bytes, type_code: str) -> uuid.UUID | None:
        return await self.s.scalar(
            select(Identifier.id).where(
                Identifier.type_code == type_code,
                Identifier.value_hmac == value_hmac,
                Identifier.deleted_at.is_(None),
            )
        )

    async def _cluster_for(self, value_hmac: bytes, type_code: str) -> uuid.UUID | None:
        ident_id = await self._identifier_id(value_hmac, type_code)
        if ident_id is None:
            return None
        return await self.identity.cluster_id_of(ident_id)

    async def _facts(self, cluster_id: uuid.UUID | None, direction: str) -> SideFacts:
        if cluster_id is None:
            return SideFacts()
        return (await self.side_facts_many([cluster_id], direction))[cluster_id]

    async def side_facts_many(
        self, cluster_ids: Iterable[uuid.UUID | None], direction: str
    ) -> dict[uuid.UUID, SideFacts]:
        ids = list(dict.fromkeys(c for c in cluster_ids if c is not None))
        if not ids:
            return {}
        rows = await self.s.execute(
            select(IdentifierLink.cluster_id, *_fact_columns())
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .where(IdentifierLink.cluster_id.in_(ids), *_published(direction))
        )
        grouped: dict[uuid.UUID, list] = {c: [] for c in ids}
        for cluster_id, *row in rows:
            grouped[cluster_id].append(row)
        out = {c: _side_facts(grouped[c]) for c in ids}
        await self._tiers(out, direction)
        return out

    async def _number_facts(
        self, cluster_id: uuid.UUID | None, part: list[uuid.UUID] | None, direction: str
    ) -> SideFacts:
        if part is None:
            return await self._facts(cluster_id, direction)
        rows = await self.s.execute(
            select(*_fact_columns()).where(
                Claim.target_identifier_id.in_(part), *_published(direction)
            )
        )
        facts = _side_facts(rows)
        if not facts.reviewed_total:
            facts.tier = _unreviewed_tier(facts)
            return facts
        tier = await TrustScoreService(self.s).tier_of(part, SIDES[direction])
        facts.tier = tier if tier not in _UNREVIEWED_TIERS else "single_report"
        return facts

    async def _own_part(
        self, ident_id: uuid.UUID | None, cluster_id: uuid.UUID | None
    ) -> list[uuid.UUID] | None:
        if ident_id is None or cluster_id is None:
            return None
        owner_edge = await self.s.scalar(
            select(IdentifierEdge.id)
            .where(
                IdentifierEdge.reason_code == OWNER_LINKED,
                IdentifierEdge.status == "active",
                or_(
                    IdentifierEdge.identifier_a_id == ident_id,
                    IdentifierEdge.identifier_b_id == ident_id,
                ),
            )
            .limit(1)
        )
        if owner_edge is None:
            return None
        members = set(
            await self.s.scalars(
                select(IdentifierLink.identifier_id).where(
                    IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None)
                )
            )
        )
        edges = await self.s.execute(
            select(IdentifierEdge.identifier_a_id, IdentifierEdge.identifier_b_id).where(
                IdentifierEdge.status == "active",
                IdentifierEdge.reason_code != OWNER_LINKED,
                IdentifierEdge.identifier_a_id.in_(members),
            )
        )
        near: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        for a, b in edges:
            if b in members:
                near[a].add(b)
                near[b].add(a)
        part, todo = {ident_id}, [ident_id]
        while todo:
            for other in near[todo.pop()] - part:
                part.add(other)
                todo.append(other)
        return None if part >= members else sorted(part)

    async def _tiers(self, facts_by_cluster: dict[uuid.UUID, SideFacts], direction: str) -> None:
        reviewed = []
        for cluster_id, facts in facts_by_cluster.items():
            if facts.reviewed_total:
                reviewed.append(cluster_id)
            else:
                facts.tier = _unreviewed_tier(facts)
        if not reviewed:
            return
        side = {"buyer_to_seller": "seller", "seller_to_buyer": "buyer", "to_delivery": "delivery"}[
            direction
        ]
        stored = dict(
            (
                await self.s.execute(
                    select(TrustScore.cluster_id, TrustScore.tier).where(
                        TrustScore.cluster_id.in_(reviewed), TrustScore.side == side
                    )
                )
            ).all()
        )
        for cluster_id in reviewed:
            tier = stored.get(cluster_id)
            ok = tier and tier not in ("no_reports", "under_review", "under_final_review")
            facts_by_cluster[cluster_id].tier = tier if ok else "single_report"

    async def _buyer_report(
        self,
        cluster_id: uuid.UUID | None,
        watermark: str,
        direction: str = "seller_to_buyer",
        *,
        part: list[uuid.UUID] | None = None,
    ) -> BuyerReport:
        if cluster_id is None:
            return BuyerReport(False, 0, 0, [], watermark)
        replied = answered_sql()
        stmt = (
            select(
                Claim.incident_date,
                Claim.claim_type_code,
                Claim.status,
                Claim.outcome_code,
                Claim.claimant_user_id,
                replied,
            )
            .where(
                Claim.direction == direction,
                Claim.visibility == "public",
                Claim.status != "removed_by_moderation",
                moderator_reviewed(),
            )
            .order_by(Claim.incident_date.desc())
        )
        if part is None:
            stmt = stmt.join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            ).where(IdentifierLink.cluster_id == cluster_id)
        else:
            stmt = stmt.where(Claim.target_identifier_id.in_(part))
        rows = (await self.s.execute(stmt)).all()
        items = [
            BuyerReportItem(
                month=incident.strftime("%Y-%m"),
                type=type_code or "unclassified",
                status=status,
                outcome=outcome,
                buyer_replied=has_reply,
            )
            for incident, type_code, status, outcome, _, has_reply in rows
        ]
        reporters = {row[4] for row in rows}
        tier = (
            (await self._number_facts(cluster_id, part, direction)).tier if items else "no_reports"
        )
        if direction != "seller_to_buyer":
            positive = BuyerCommerce()
        elif part is None:
            positive = await buyer_commerce(self.s, cluster_id)
        else:
            positive = await numbers_buyer_commerce(self.s, part)
        return BuyerReport(
            bool(items),
            len(items),
            len(reporters),
            items,
            watermark,
            tier=tier,
            orders_delivered_confirmed=positive.orders_delivered_confirmed,
            stores_delivered=positive.stores,
        )

    async def _store_facts(
        self,
        ident_id: uuid.UUID | None,
        cluster_id: uuid.UUID | None,
        claims: SideFacts,
        photos: PhotoFacts,
        commerce: "StoreCommerce",
    ) -> StoreFacts:
        facts = StoreFacts()
        profile = (
            await self.s.scalar(select(Profile).where(Profile.identifier_id == ident_id))
            if ident_id
            else None
        )
        if profile is None:
            return facts
        group = await self._same_account_profiles(profile)
        ids = [p.id for p in group]
        first = (
            await self.s.execute(
                select(OwnershipPeriod.started_at, OwnershipPeriod.verification_kind)
                .where(
                    OwnershipPeriod.profile_id.in_(ids),
                    OwnershipPeriod.ended_at.is_(None),
                    OwnershipPeriod.valid_until > datetime.now(UTC),
                )
                .order_by(OwnershipPeriod.started_at)
                .limit(1)
            )
        ).first()
        if first is not None:
            facts.verified_since, facts.verification_kind = first
        facts.owner_verified = facts.verified_since is not None
        if facts.owner_verified:
            facts.business_phone = await BusinessPhoneService(self.s, self.crypto).public_number(
                [profile.id] + [p.id for p in group if p.id != profile.id]
            )
        facts.current_handle = profile.current_handle
        handles = await self.s.execute(
            select(ProfileHandleHistory.handle, func.min(ProfileHandleHistory.seen_from))
            .where(ProfileHandleHistory.profile_id.in_(ids))
            .group_by(ProfileHandleHistory.handle)
            .order_by(func.min(ProfileHandleHistory.seen_from))
        )
        facts.handles_seen = [(h, seen) for h, seen in handles]
        facts.previous_handles = [h for h, _ in facts.handles_seen if h != profile.current_handle]

        if cluster_id is not None and claims.reviewed_total:
            rows = (
                await self.s.execute(
                    select(answered_sql(), ClaimOutcome.category)
                    .select_from(Claim)
                    .join(
                        IdentifierLink,
                        (IdentifierLink.identifier_id == Claim.target_identifier_id)
                        & IdentifierLink.removed_at.is_(None),
                    )
                    .outerjoin(ClaimOutcome, ClaimOutcome.code == Claim.outcome_code)
                    .where(
                        IdentifierLink.cluster_id == cluster_id,
                        Claim.direction == "buyer_to_seller",
                        Claim.visibility == "public",
                        Claim.status != "removed_by_moderation",
                        moderator_reviewed(),
                    )
                )
            ).all()
            facts.reviewed_claims = len(rows)
            facts.answered = sum(1 for has_reply, _ in rows if has_reply)
            facts.settled = sum(1 for _, category in rows if category == "resolved")

        public = (
            facts.owner_verified
            or claims.reviewed_total
            or claims.under_review
            or claims.under_final_review
            or commerce.orders_delivered_confirmed
            or commerce.ratings.count
            or photos.photos_indexed
            or facts.previous_handles
        )
        if public:
            facts.first_seen = min(p.created_at for p in group)
            facts.profile_id = profile.id
            facts.name = await self._store_name(profile)
        return facts

    async def _store_name(self, profile: Profile) -> str:
        details = await self.s.get(StoreDetails, profile.id)
        hint = await self.s.scalar(
            select(Identifier.display_hint).where(Identifier.id == profile.identifier_id)
        )
        return (
            (details.name if details and details.name else None)
            or profile.current_handle
            or hint
            or profile.url
        )

    async def _reports(
        self,
        cluster_id: uuid.UUID | None,
        direction: str,
        *,
        store: StoreFacts | None = None,
        carrier: bool = False,
    ) -> tuple[list[ReportRow], list[TimelineEvent]]:
        if cluster_id is None:
            return [], []
        limit = max(1, int(await get_setting(self.s, "lookup_report_rows")))
        stmt = (
            select(Claim, listed_sql().label("listed"), ClaimOutcome.category, ClaimOutcome.set_by)
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .outerjoin(ClaimOutcome, ClaimOutcome.code == Claim.outcome_code)
            .where(
                IdentifierLink.cluster_id == cluster_id,
                Claim.direction == direction,
                Claim.visibility.in_(("pending_public", "public")),
                Claim.status != "removed_by_moderation",
            )
            .execution_options(populate_existing=True)
        )
        if carrier:
            stmt = stmt.where(public_kind_sql())
        items: list[_ReportClaim] = []
        for claim, listed, category, set_by in (await self.s.execute(stmt)).all():
            state = public_state(claim)
            if (
                state is None
                and claim.visibility == "pending_public"
                and claim.status == "submitted"
            ):
                state = "under_review"
            if state is not None:
                items.append(_ReportClaim(claim, state, bool(listed), category, set_by))
        items.sort(key=lambda i: (i.claim.incident_date, i.claim.created_at), reverse=True)
        rows = [
            ReportRow(
                type=i.claim.claim_type_code,
                state=i.state,
                status=i.claim.status,
                outcome=None if i.state == "under_review" else i.claim.outcome_code,
                month=i.claim.incident_date.strftime("%Y-%m"),
                case_number=i.claim.case_number if i.listed else None,
            )
            for i in items[:limit]
        ]
        return rows, _timeline(items, store, limit)

    async def _same_account_profiles(self, profile: Profile) -> list[Profile]:
        seen, frontier = {profile.identifier_id}, [profile.identifier_id]
        for _ in range(10):
            if not frontier:
                break
            rows = await self.s.execute(
                select(IdentifierEdge.identifier_a_id, IdentifierEdge.identifier_b_id).where(
                    IdentifierEdge.reason_code == "same_account",
                    IdentifierEdge.status == "active",
                    or_(
                        IdentifierEdge.identifier_a_id.in_(frontier),
                        IdentifierEdge.identifier_b_id.in_(frontier),
                    ),
                )
            )
            frontier = [x for pair in rows for x in pair if x not in seen]
            seen.update(frontier)
        return list(await self.s.scalars(select(Profile).where(Profile.identifier_id.in_(seen))))

    async def _log(
        self,
        user: User | None,
        query_type: str,
        value_hmac: bytes,
        cluster_id: uuid.UUID | None,
        purpose: str,
        ip: str | None,
        watermark: str | None = None,
    ) -> None:
        self.s.add(
            Lookup(
                user_id=user.id if user else None,
                query_type=query_type,
                query_hmac=value_hmac,
                result_cluster_id=cluster_id,
                purpose=purpose,
                ip_hash=self.crypto.hmac("ip", ip) if ip else None,
                watermark_code=watermark,
            )
        )
        await self.s.flush()


from app.services.carrier_stats import CarrierStats, carrier_stats, carriers_stats  # noqa: E402
from app.services.commerce_facts import (  # noqa: E402
    BuyerCommerce,
    StoreCommerce,
    buyer_commerce,
    numbers_buyer_commerce,
    profiles_commerce,
    store_commerce,
)
