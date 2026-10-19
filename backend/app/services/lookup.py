"""Lookup: "has this store / number been reported?"

Access rules (project-context principle 7, 8b):
- Store lookup: anyone, no sign-in, minimal facts (counts only, never linked numbers).
- Phone lookup: signed-in users only, rate-limited.
- Buyer→seller claims: visible to every allowed viewer.
- Seller→buyer claims (about private buyers):
  - the number's owner and staff see the facts;
  - verified stores checking a full number get a buyer report: reviewed claims only
    (dismissed never shown), month (not day), type, status, outcome, whether the
    buyer replied, how many different stores; never who reported, never evidence.
    Every report carries a watermark code tied to the checking store;
  - everyone else sees nothing.
- Never confirms whether an unknown target exists: unknown = all zeros.
- Only public-facing claims count (public states: services/public_disputes.py). Private
  claims (not published yet) are invisible. "Non vérifié" claims (published after the
  automatic checks) and old "pending_public" rows show as "under review" (count + type);
  claims published by the AI fast-track ("Revue finale") as "under final review" (count +
  type); both weigh nothing until a moderator confirms them. Buyer / agent reports and the
  store's response record only use moderator-reviewed claims.
- Store lookups also return the store's public fact sheet (owner verified, first seen,
  name history, response record); delivery companies are public, agents never are.
- A marketplace listing or a share link (needs_resolution) answers for the seller its public
  view names (services/listing_seller: cached, short, never failing the lookup), said in
  `resolved_from`; unless the link itself is on record here (its own claims or links), then it
  answers for itself as before. No seller found: `link_unresolved` with why (`unresolved`).
"""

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
    """The scan box got a phone number or a wallet: those never answer in place."""

    status_code = 400
    code = "not_a_store"


# A phone number as people type it ("+216 22 123 456", "22.123.456", "٢٢١٢٣٤٥٦"), or a wallet
# word followed by one ("d17 22123456"): never a store link.
_NUMBER = re.compile(r"[+\d\s().\-]+")  # \d takes Arabic-Indic digits too
_WALLET = re.compile(r"[a-z0-9_\-]{2,32}[\s:]+[+\d\s().\-]{6,}", re.IGNORECASE)


def looks_like_number(text: str) -> bool:
    text = text.strip()
    digits = sum(ch.isdigit() for ch in text)
    return digits >= 6 and bool(_NUMBER.fullmatch(text) or _WALLET.fullmatch(text))


def moderator_reviewed():
    """Public claims a moderator has reviewed (automatically published ones, "Non vérifié"
    or "Revue finale", only once confirmed)."""
    return or_(
        and_(Claim.fast_tracked_at.is_(None), Claim.unverified_published_at.is_(None)),
        Claim.reviewed_by.is_not(None),
    )


@dataclass
class SideFacts:
    under_review: int = 0
    # Count + type of claims under review (the claimant's type or "unclassified").
    under_review_by_type: dict[str, int] = field(default_factory=dict)
    # Published after automatic evidence checks, waiting for a moderator's final
    # review: count + type only, like under review (not counted as reviewed).
    under_final_review: int = 0
    under_final_review_by_type: dict[str, int] = field(default_factory=dict)
    reviewed_total: int = 0
    by_type: dict[str, int] = field(default_factory=dict)
    by_status: dict[str, int] = field(default_factory=dict)
    by_outcome: dict[str, int] = field(default_factory=dict)
    # Public tier (describes the evidence, never the person). The score stays internal.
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
    month: str  # YYYY-MM
    type: str
    status: str
    outcome: str | None
    buyer_replied: bool


@dataclass
class BuyerReport:
    """Private report for verified stores, about a buyer or a delivery agent."""

    reported: bool
    total: int
    distinct_reporters: int  # buyer report: different stores
    items: list[BuyerReportItem]
    watermark: str
    tier: str = "no_reports"
    orders_delivered_confirmed: int = 0  # delivered to this number, buyer confirmed
    stores_delivered: int = 0


@dataclass
class StoreFacts:
    """A store's public fact sheet: facts about the store, never a verdict."""

    # "Owner verified" badge: someone proved control of this store (this account,
    # also under its earlier handles). Never inherited from linked stores.
    owner_verified: bool = False
    # How: "social" (a code on its page elsewhere) | "native" (a store born on TrustLinkTN,
    # by its owner's e-mail). None while not verified.
    verification_kind: str | None = None
    verified_since: datetime | None = None
    first_seen: datetime | None = None  # first time TrustLinkTN saw this store
    current_handle: str | None = None
    previous_handles: list[str] = field(default_factory=list)  # name-change history
    # The number the verified owner chose to publish (SMS-confirmed), in full. Never
    # the owner's own phone. None while unverified / lapsed or none published.
    business_phone: str | None = None
    # Response record on reviewed claims filed by buyers.
    reviewed_claims: int = 0
    answered: int = 0  # the store replied in the thread, or proposed / accepted an outcome
    settled: int = 0  # resolved by agreement
    # The store as TrustLinkTN names it (its page and its follow button) and the name the public
    # disputes show. Both stay empty until the store has something public, like first_seen:
    # they would reveal a store that only has a private claim.
    profile_id: uuid.UUID | None = None
    name: str | None = None
    # (handle, first seen), oldest first, across the renames: the timeline's name changes.
    handles_seen: list[tuple[str, datetime]] = field(default_factory=list)


@dataclass
class ReportRow:
    """One report on a store / company, as a row (VER-1). Facts about the claim, never who filed
    it, never its text or evidence. Under review: type and month only (no case number, no
    outcome)."""

    type: str | None  # the claim type; None = not classified yet
    state: str  # under_review | unverified | final_review | verified
    status: str
    outcome: str | None
    month: str  # YYYY-MM
    case_number: str | None  # only a public dispute (its page)


@dataclass
class TimelineEvent:
    """One dated fact about a store / company (VER-2); `values` holds codes and handles only."""

    kind: str  # first_seen | owner_verified | name_change | first_report | first_public_dispute
    #           | resolved | decided
    at: datetime
    values: dict[str, str] = field(default_factory=dict)


@dataclass
class UnresolvedLink:
    """A listing or a share link no seller was found for, and why (the app says what to paste
    instead): services/listing_seller REASONS."""

    reason: str  # short_link | not_allowed | not_read | seller_hidden | no_shop | gone
    platform: str
    listing: bool  # a marketplace listing (else a share / short link)


@dataclass
class _Target:
    """What a store lookup answers for: the pasted link, or the seller its listing names."""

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
    kind: str  # store | phone | carrier
    display: str
    seller_side: SideFacts  # claims filed by buyers (against a seller)
    buyer_side: SideFacts | None  # claims filed by sellers; None = not allowed to see
    is_self: bool = False
    # Verified stores checking a buyer. None = not applicable.
    buyer_report: BuyerReport | None = None
    photos: PhotoFacts | None = None
    # Positive history (confirmed orders, ratings): facts, separate from claims.
    commerce: "StoreCommerce | None" = None
    # Delivery: claims against a company (public) / against a number as a delivery
    # agent (facts for the agent and staff; a report for verified stores).
    delivery_side: SideFacts | None = None
    delivery_report: BuyerReport | None = None
    delivery_stats: "CarrierStats | None" = None
    store: StoreFacts | None = None
    # A share / short link or a listing we couldn't match: "nothing found" means nothing here,
    # so the UI asks for the page address instead of showing a clean result (`unresolved`: why).
    link_unresolved: bool = False
    unresolved: UnresolvedLink | None = None
    # A listing / share link whose public view named its seller: the answer is that seller's.
    resolved_from: SellerFound | None = None
    # Store and delivery company lookups only (VER-1, VER-2): the reports as rows, the dated
    # facts. A phone lookup never has any (counts only).
    reports: list[ReportRow] = field(default_factory=list)
    timeline: list[TimelineEvent] = field(default_factory=list)
    # A signed-in store check: what changed since this reader's last check (VER-3).
    since_last_check: "SinceLastCheck | None" = None
    # A signed-in store check of a store TrustLinkTN names (`store.profile_id`): the reader follows
    # it ("+ Suivre" starts from it). None = signed out, or nothing to follow.
    viewer_following: bool | None = None


@dataclass
class StoreOverview:
    """A store's public facts, as a store lookup computes them."""

    profile: Profile
    claims: SideFacts
    store: StoreFacts
    photos: PhotoFacts
    commerce: "StoreCommerce"

    @property
    def public(self) -> bool:
        """TrustLinkTN has something public about this store (the rule of `first_seen`)."""
        return self.store.profile_id is not None


@dataclass
class BriefStore:
    profile_id: uuid.UUID
    name: str
    slug: str | None  # its page on TrustLinkTN (/stores/<slug>), once it has one
    platform: str | None
    verified: bool
    verification_kind: str | None  # social | native


@dataclass
class StoreBrief:
    """The scan box's one-line answer for a store link (the full facts: LookupService.store)."""

    known: bool  # TrustLinkTN has something public about this store; false = all zeros
    store: BriefStore | None
    tier: str  # the public evidence tier, as in the lookup
    facts: StoreCounts  # public disputes: how many, settled, still unanswered
    # A share / short link we can't match offline: "unknown" means nothing matched this link,
    # so the app asks for the page address instead of showing a clean answer.
    link_unresolved: bool = False
    unresolved: UnresolvedLink | None = None
    resolved_from: SellerFound | None = None  # a listing: the answer is its seller's


@dataclass
class _ReportClaim:
    claim: Claim
    state: str  # under_review | unverified | final_review | verified
    listed: bool  # a public dispute (case number, public page)
    category: str | None  # the outcome's category
    set_by: str | None  # the outcome's kind: both_parties | moderator | system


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
    """The dated facts about a store or a company, oldest first: no person, no claim text. A claim
    that is not a public dispute (its page is not public) only gives a month, never a day."""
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
        await self._log(user, "store", value_hmac, cluster_id, "seller_check", ip)
        since = following = None
        if user is not None and store.profile_id is not None:
            # Signed in: this check becomes "your last check" of the store (a store with nothing
            # public yet is not kept: a lookup never records an unknown store).
            from app.services.checks import ChecksService  # checks imports this module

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
        )

    async def _follows(self, user: User, profile_id: uuid.UUID) -> bool:
        """The reader follows this store (`PUT /stores/{profile_id}/follow`)."""
        return (
            await self.s.scalar(
                select(StoreFollow.id).where(
                    StoreFollow.user_id == user.id, StoreFollow.profile_id == profile_id
                )
            )
            is not None
        )

    async def store_overview(self, profile: Profile) -> "StoreOverview":
        """The public facts of a known store, the same ones a store lookup answers (my checks and
        the shared report read them again later)."""
        cluster_id = await self.identity.cluster_id_of(profile.identifier_id)
        claims = await self._facts(cluster_id, "buyer_to_seller")
        photos = await photo_facts(self.s, cluster_id)
        commerce = await store_commerce(self.s, self.crypto, cluster_id)
        store = await self._store_facts(profile.identifier_id, cluster_id, claims, photos, commerce)
        return StoreOverview(profile, claims, store, photos, commerce)

    async def store_brief(self, q: str, *, user: User | None, ip: str | None) -> StoreBrief:
        """The scan box's one line for a pasted store link: who it is, its public tier and how
        many public disputes. Same rate limit and same log as the store lookup. A phone number or
        a wallet never answers here (`NotAStoreError`): a number is looked up signed in, never
        in the scan box. An unknown store, or one with nothing public, is `known: false`."""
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
        # Like the fact sheet's "first seen": only a store with something public is known, so
        # the answer never reveals a store that only has a private claim.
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
        """Public: every active delivery company with its facts (companies only;
        individual delivery agents are never listed or public)."""
        out = []
        carriers = await self.s.scalars(
            select(Carrier).where(Carrier.active).order_by(Carrier.name)
        )
        for carrier in list(carriers):
            cluster_id = await self._cluster_for(
                self.crypto.hmac("carrier", carrier.code), "carrier"
            )
            out.append(
                CarrierSummary(
                    carrier.code,
                    carrier.name,
                    carrier.website,
                    await self._facts(cluster_id, "to_delivery"),
                    await carrier_stats(self.s, carrier.code),
                )
            )
        return out

    async def carrier(self, code: str, *, user: User | None, ip: str | None) -> LookupResult:
        """Public: reports against a delivery company + its stats from the order book."""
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
            # One code per lookup, on both private reports, logged below: a leaked
            # screenshot of either report traces back to this store.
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
        )

    # ---------- internals ----------

    async def _target(self, parsed: ParsedProfile, ident_id: uuid.UUID | None) -> _Target:
        """What a store link answers for. A listing or a share link (needs_resolution) answers
        for the seller its public view names, read by services/listing_seller (cached, a few
        seconds at most, never an error), unless the link itself is on record here: then its
        own record, as before. A known listing (a claim named it) also gets its seller as a
        suggested `same_listing` link for moderators; an unknown one is never recorded."""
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
        """The link has a record of its own here: linked to another identifier (a share link a
        snapshot followed, a moderator's link, a number in the same claim) or public claims."""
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
        """Public claim facts (counts, types, outcomes, tier) of several clusters in two
        queries (store cards, directory, suggestions); exactly the rules of one lookup.
        A cluster without claims gets empty facts (tier no_reports)."""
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
        # Without reviewed claims the tier follows the facts of this request, never a
        # stored row (it may predate a new pending claim, a dismissal or a split).
        # Same order as trust_score.compute.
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
            # Not computed yet (the worker runs right after each moderation event).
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
        """Private report for verified stores: about a buyer, or about a delivery agent
        (direction to_delivery). Reviewed claims only; never who reported."""
        if cluster_id is None:
            return BuyerReport(False, 0, 0, [], watermark)
        replied = answered_sql()  # a reply, or an outcome the buyer / agent proposed or accepted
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
        # Reviewed claims only: without any, the tier never says "under review"
        # (that would reveal a claim no moderator has seen yet).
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
        # The same platform account under its other handles (a renamed store).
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
                    # answered: a reply, or an outcome the store proposed or accepted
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

        # "First seen" only once the store has something public: otherwise the date
        # would reveal that a private (not yet reviewed) claim exists.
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
        """The name the public disputes show: the store's own, else its handle."""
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
        """The reports on a store or a delivery company as rows, newest first (VER-1), and the
        dated facts about it, oldest first (VER-2). The same claims the counts are made of
        (`side_facts_many`): published ones only, so a private, pulled-back, removed or
        dismissed claim never appears. Rows say what the claim is (type, state, status, outcome,
        month); only a public dispute has a case number (its page); one under review shows its
        type and month, nothing more. Never who filed it, never its text or evidence."""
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
            # Fresh rows (a session shared across requests, as in tests, may hold old ones).
            .execution_options(populate_existing=True)
        )
        if carrier:  # a delivery report about a company, never about an agent's number
            stmt = stmt.where(public_kind_sql())
        items: list[_ReportClaim] = []
        for claim, listed, category, set_by in (await self.s.execute(stmt)).all():
            state = public_state(claim)
            if (
                state is None
                and claim.visibility == "pending_public"
                and claim.status == "submitted"
            ):
                state = "under_review"  # an old row: counted as under review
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
        """Profiles linked by an active same_account edge (renames), this one included."""
        seen, frontier = {profile.identifier_id}, [profile.identifier_id]
        for _ in range(10):  # a handful of renames at most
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


# After LookupService on purpose: commerce_facts imports modules that import lookup.
from app.services.carrier_stats import CarrierStats, carrier_stats  # noqa: E402
from app.services.commerce_facts import (  # noqa: E402
    BuyerCommerce,
    StoreCommerce,
    buyer_commerce,
    numbers_buyer_commerce,
    profiles_commerce,
    store_commerce,
)
