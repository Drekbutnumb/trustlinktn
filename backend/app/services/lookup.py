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
- Only public-facing claims count: pending_public ("under review") or public (reviewed).
  Private claims (new reporters, not yet moderated) are invisible here.
"""

import secrets
import uuid
from collections import Counter
from dataclasses import dataclass, field

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError
from app.core.rate_limit import hit
from app.models.claims import Claim, ClaimEntry
from app.models.commerce import Carrier
from app.models.credibility import TrustScore
from app.models.identity import Identifier, IdentifierLink
from app.models.system import Lookup
from app.models.users import User
from app.services.auth import ForbiddenError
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


@dataclass
class SideFacts:
    under_review: int = 0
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
    reported: bool
    total: int
    distinct_stores: int
    items: list[BuyerReportItem]
    watermark: str
    tier: str = "no_reports"
    orders_delivered_confirmed: int = 0  # delivered to this number, buyer confirmed
    stores_delivered: int = 0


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
        cluster_id = await self._cluster_for(value_hmac, "profile")
        facts = await self._facts(cluster_id, "buyer_to_seller")
        await self._log(user, "store", value_hmac, cluster_id, "seller_check", ip)
        return LookupResult(
            "store",
            parsed.display,
            facts,
            None,
            photos=await photo_facts(self.s, cluster_id),
            commerce=await store_commerce(self.s, self.crypto, cluster_id),
        )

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
        if is_self or is_staff(user):
            buyer_side = await self._facts(cluster_id, "seller_to_buyer")
            delivery_side = await self._facts(cluster_id, "to_delivery")
        elif await can_check_buyers(self.s, user):
            buyer_report = await self._buyer_report(cluster_id)
            delivery_report = await self._buyer_report(cluster_id, "to_delivery")

        if is_self:
            purpose = "self_check"
        elif buyer_side is not None or buyer_report is not None:
            purpose = "buyer_check"
        else:
            purpose = "seller_check"
        watermark = buyer_report.watermark if buyer_report else None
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

    async def _cluster_for(self, value_hmac: bytes, type_code: str) -> uuid.UUID | None:
        ident_id = await self.s.scalar(
            select(Identifier.id).where(
                Identifier.type_code == type_code,
                Identifier.value_hmac == value_hmac,
                Identifier.deleted_at.is_(None),
            )
        )
        if ident_id is None:
            return None
        return await self.identity.cluster_id_of(ident_id)

    async def _facts(self, cluster_id: uuid.UUID | None, direction: str) -> SideFacts:
        facts = SideFacts()
        if cluster_id is None:
            return facts
        rows = await self.s.execute(
            select(Claim.claim_type_code, Claim.status, Claim.visibility, Claim.outcome_code)
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .where(
                IdentifierLink.cluster_id == cluster_id,
                Claim.direction == direction,
                Claim.visibility.in_(("pending_public", "public")),
                Claim.status != "removed_by_moderation",
            )
        )
        by_type: Counter[str] = Counter()
        by_status: Counter[str] = Counter()
        by_outcome: Counter[str] = Counter()
        for type_code, status, visibility, outcome in rows:
            if visibility == "pending_public" and status == "submitted":
                facts.under_review += 1
            elif visibility == "public":
                facts.reviewed_total += 1
                by_type[type_code or "unclassified"] += 1
                by_status[status] += 1
                if outcome:
                    by_outcome[outcome] += 1
        facts.by_type, facts.by_status = dict(by_type), dict(by_status)
        facts.by_outcome = dict(by_outcome)
        facts.tier = await self._tier(cluster_id, direction, facts)
        return facts

    async def _tier(self, cluster_id: uuid.UUID, direction: str, facts: SideFacts) -> str:
        side = {"buyer_to_seller": "seller", "seller_to_buyer": "buyer", "to_delivery": "delivery"}[
            direction
        ]
        stored = await self.s.scalar(
            select(TrustScore.tier).where(
                TrustScore.cluster_id == cluster_id, TrustScore.side == side
            )
        )
        if stored:
            return stored
        # Not computed yet (the worker runs right after each moderation event).
        if facts.reviewed_total:
            return "single_report"
        return "under_review" if facts.under_review else "no_reports"

    async def _buyer_report(
        self, cluster_id: uuid.UUID | None, direction: str = "seller_to_buyer"
    ) -> BuyerReport:
        """Private report for verified stores: about a buyer, or about a delivery agent
        (direction to_delivery). Reviewed claims only; never who reported."""
        watermark = secrets.token_hex(4).upper()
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
        stores = {row[4] for row in rows}
        facts = await self._facts(cluster_id, direction)
        positive = await buyer_commerce(
            self.s, cluster_id if direction == "seller_to_buyer" else None
        )
        return BuyerReport(
            bool(items),
            len(items),
            len(stores),
            items,
            watermark,
            tier=facts.tier,
            orders_delivered_confirmed=positive.orders_delivered_confirmed,
            stores_delivered=positive.stores,
        )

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
