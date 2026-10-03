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
- Only public-facing claims count: pending_public ("under review": count + type) or
  public (reviewed). Private claims (new reporters, not yet moderated) are invisible.
  Claims published by the AI fast-track show as "under final review" (count + type)
  until a moderator confirms them; buyer / agent reports and the store's response
  record only use moderator-reviewed claims.
- Store lookups also return the store's public fact sheet (owner verified, first seen,
  name history, response record); delivery companies are public, agents never are.
"""

import secrets
import uuid
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError
from app.core.rate_limit import hit
from app.models.claims import Claim, ClaimEntry, ClaimOutcome
from app.models.commerce import Carrier
from app.models.credibility import TrustScore
from app.models.identity import (
    Identifier,
    IdentifierEdge,
    IdentifierLink,
    Profile,
    ProfileHandleHistory,
)
from app.models.ownership import OwnershipPeriod
from app.models.system import Lookup
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.business_phone import BusinessPhoneService
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.profile_url import ParsedPhoneLink, parse_profile_url
from app.services.identity.service import IdentityService
from app.services.image_match import PhotoFacts, photo_facts
from app.services.permissions import can_check_buyers, is_staff
from app.services.sanctions import active_kinds
from app.services.settings import get_setting


class AuthRequiredError(AppError):
    status_code = 401
    code = "auth_required"


def moderator_reviewed():
    """Public claims a moderator has reviewed (fast-tracked ones only once confirmed)."""
    return or_(Claim.fast_tracked_at.is_(None), Claim.reviewed_by.is_not(None))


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
    answered: int = 0  # the store replied in the thread
    settled: int = 0  # resolved by agreement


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
    # A share / short link we can't match offline: "nothing found" means nothing here,
    # so the UI asks for the page address instead of showing a clean result.
    link_unresolved: bool = False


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
        ident_id = await self._identifier_id(value_hmac, "profile")
        cluster_id = await self.identity.cluster_id_of(ident_id) if ident_id else None
        facts = await self._facts(cluster_id, "buyer_to_seller")
        photos = await photo_facts(self.s, cluster_id)
        commerce = await store_commerce(self.s, self.crypto, cluster_id)
        store = await self._store_facts(ident_id, cluster_id, facts, photos, commerce)
        await self._log(user, "store", value_hmac, cluster_id, "seller_check", ip)
        return LookupResult(
            "store",
            parsed.display,
            facts,
            None,
            photos=photos,
            commerce=commerce,
            store=store,
            link_unresolved=parsed.needs_resolution and ident_id is None,
        )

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
        await self._log(user, "carrier", value_hmac, cluster_id, "carrier_check", ip)
        return LookupResult(
            "carrier",
            carrier.name,
            SideFacts(),
            None,
            delivery_side=facts,
            delivery_stats=await carrier_stats(self.s, carrier.code),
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

        cluster_id = await self._cluster_for(value_hmac, "phone")
        seller_side = await self._facts(cluster_id, "buyer_to_seller")
        buyer_side, buyer_report = None, None
        delivery_side, delivery_report = None, None
        watermark = None
        if is_self or is_staff(user):
            buyer_side = await self._facts(cluster_id, "seller_to_buyer")
            delivery_side = await self._facts(cluster_id, "to_delivery")
        elif await can_check_buyers(self.s, user):
            # One code per lookup, on both private reports, logged below: a leaked
            # screenshot of either report traces back to this store.
            watermark = secrets.token_hex(4).upper()
            buyer_report = await self._buyer_report(cluster_id, watermark)
            delivery_report = await self._buyer_report(cluster_id, watermark, "to_delivery")

        if is_self:
            purpose = "self_check"
        elif buyer_side is not None or buyer_report is not None:
            purpose = "buyer_check"
        else:
            purpose = "seller_check"
        await self._log(user, "phone", value_hmac, cluster_id, purpose, ip, watermark)
        return LookupResult(
            "phone",
            mask_phone(phone),
            seller_side,
            buyer_side,
            is_self,
            buyer_report,
            photos=await photo_facts(self.s, cluster_id),
            commerce=await store_commerce(self.s, self.crypto, cluster_id),
            delivery_side=delivery_side,
            delivery_report=delivery_report,
        )

    # ---------- internals ----------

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
        out = {c: SideFacts() for c in ids}
        if not ids:
            return out
        final_review = (Claim.fast_tracked_at.is_not(None) & Claim.reviewed_by.is_(None)).label(
            "final_review"
        )
        rows = await self.s.execute(
            select(
                IdentifierLink.cluster_id,
                Claim.claim_type_code,
                Claim.status,
                Claim.visibility,
                Claim.outcome_code,
                final_review,
            )
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .where(
                IdentifierLink.cluster_id.in_(ids),
                Claim.direction == direction,
                Claim.visibility.in_(("pending_public", "public")),
                Claim.status != "removed_by_moderation",
            )
        )
        counters: dict[uuid.UUID, dict[str, Counter[str]]] = {
            c: {k: Counter() for k in ("type", "status", "outcome", "pending", "final")}
            for c in ids
        }
        for cluster_id, type_code, status, visibility, outcome, in_final_review in rows:
            facts, n = out[cluster_id], counters[cluster_id]
            if visibility == "pending_public" and status == "submitted":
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
        for cluster_id, facts in out.items():
            n = counters[cluster_id]
            facts.by_type, facts.by_status = dict(n["type"]), dict(n["status"])
            facts.by_outcome = dict(n["outcome"])
            facts.under_review_by_type = dict(n["pending"])
            facts.under_final_review_by_type = dict(n["final"])
        await self._tiers(out, direction)
        return out

    async def _tiers(self, facts_by_cluster: dict[uuid.UUID, SideFacts], direction: str) -> None:
        # Without reviewed claims the tier follows the facts of this request, never a
        # stored row (it may predate a new pending claim, a dismissal or a split).
        # Same order as trust_score.compute.
        reviewed = []
        for cluster_id, facts in facts_by_cluster.items():
            if facts.reviewed_total:
                reviewed.append(cluster_id)
            elif facts.under_final_review:
                facts.tier = "under_final_review"
            else:
                facts.tier = "under_review" if facts.under_review else "no_reports"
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
    ) -> BuyerReport:
        """Private report for verified stores: about a buyer, or about a delivery agent
        (direction to_delivery). Reviewed claims only; never who reported."""
        if cluster_id is None:
            return BuyerReport(False, 0, 0, [], watermark)
        replied = (
            select(ClaimEntry.id)
            .where(
                ClaimEntry.claim_id == Claim.id,
                ClaimEntry.role == "respondent",
                ClaimEntry.status == "visible",
            )
            .exists()
        )
        rows = (
            await self.s.execute(
                select(
                    Claim.incident_date,
                    Claim.claim_type_code,
                    Claim.status,
                    Claim.outcome_code,
                    Claim.claimant_user_id,
                    replied,
                )
                .join(
                    IdentifierLink,
                    (IdentifierLink.identifier_id == Claim.target_identifier_id)
                    & IdentifierLink.removed_at.is_(None),
                )
                .where(
                    IdentifierLink.cluster_id == cluster_id,
                    Claim.direction == direction,
                    Claim.visibility == "public",
                    Claim.status != "removed_by_moderation",
                    moderator_reviewed(),
                )
                .order_by(Claim.incident_date.desc())
            )
        ).all()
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
        tier = (await self._facts(cluster_id, direction)).tier if items else "no_reports"
        positive = await buyer_commerce(
            self.s, cluster_id if direction == "seller_to_buyer" else None
        )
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
        facts.previous_handles = [h for h, _ in handles if h != profile.current_handle]

        if cluster_id is not None and claims.reviewed_total:
            replied = (
                select(ClaimEntry.id)
                .where(
                    ClaimEntry.claim_id == Claim.id,
                    ClaimEntry.role == "respondent",
                    ClaimEntry.status == "visible",
                )
                .exists()
            )
            rows = (
                await self.s.execute(
                    select(replied, ClaimOutcome.category)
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
        return facts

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
    StoreCommerce,
    buyer_commerce,
    store_commerce,
)
