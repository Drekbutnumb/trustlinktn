import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

from redis.asyncio import Redis
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto, get_crypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import hit, used
from app.core.tz import tunis_today
from app.models.claims import (
    ACTIVE_CLAIM_STATUSES,
    Claim,
    ClaimEntry,
    ClaimResolution,
    ClaimType,
    Evidence,
)
from app.models.commerce import Carrier, Order
from app.models.identity import IdentifierLink, Platform, Profile
from app.models.messaging import TicketAttachment
from app.models.system import OutboxJob
from app.models.users import User
from app.services import product_photo
from app.services.auth import ForbiddenError
from app.services.identity.service import IdentityService, resolve
from app.services.my_store import NATIVE_PLATFORM
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import candidate_target_ids, party_role, party_roles
from app.services.permissions import (
    can_report_buyer_without_order,
    can_report_buyers,
    has_verified_store,
    is_staff,
)
from app.services.public_disputes import withheld_parts
from app.services.sanctions import active_kinds
from app.services.settings import get_setting
from app.services.turns import ThreadTurns, TurnInfo, compute_turns, proposal_rights, turn_info

MAX_EVIDENCE_PER_ENTRY = 20
HIDDEN_TITLE = "Claim under review"
HIDDEN_TITLE_CLOSED = "Claim not published"


def hidden_title(claim: Claim) -> str:
    return HIDDEN_TITLE if claim.status == "submitted" else HIDDEN_TITLE_CLOSED


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


@dataclass
class ClaimDetail:
    claim: Claim
    entries: list[ClaimEntry]
    evidence: dict[uuid.UUID, list[Evidence]]
    viewer_role: str
    content_hidden: bool = False
    open_resolution: ClaimResolution | None = None
    allowed_entry_types: list[str] = field(default_factory=list)
    can_propose: bool = False
    turn: TurnInfo | None = None
    entry_slots: dict[uuid.UUID, tuple[int, str]] = field(default_factory=dict)
    can_answer_proposal: bool = False
    can_withdraw_proposal: bool = False
    public_title_withheld: bool = False
    public_withheld_entry_ids: list[uuid.UUID] = field(default_factory=list)
    order: Order | None = None


def missing_groups(required: list[list[str]], kinds: set[str]) -> list[list[str]]:
    return [group for group in required if not kinds.intersection(group)]


DAILY_CLAIMS_WINDOW = 86_400


def daily_claims_key(user_id: uuid.UUID) -> str:
    return f"claims:{user_id}"


@dataclass(frozen=True)
class DailyFiling:
    filed_today: int
    per_day: int
    resets_in_seconds: int | None


def content_hidden_for(claim: Claim, role: str) -> bool:
    return role == "respondent" and claim.visibility != "public"


def is_same_incident(earlier: Claim, incident_date: date, order_id: uuid.UUID | None) -> bool:
    return earlier.incident_date == incident_date and earlier.order_id == order_id


def is_late_reply(claim: Claim, role: str, counts: dict[str, int]) -> bool:
    return (
        role == "respondent"
        and claim.status == "unanswered"
        and claim.outcome_set_by is None
        and counts.get("respondent", 0) == 0
    )


async def newer_active_claim(session: AsyncSession, claim: Claim) -> bool:
    if claim.carrier_code and claim.direction == "to_delivery":
        return False
    identity = IdentityService(session, get_crypto())
    cluster_id = await identity.cluster_id_of(claim.target_identifier_id)
    same_target = or_(
        Claim.target_identifier_id == claim.target_identifier_id,
        Claim.target_identifier_id.in_(
            select(IdentifierLink.identifier_id).where(
                IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None)
            )
        ),
    )
    return bool(
        await session.scalar(
            select(Claim.id)
            .where(
                Claim.claimant_user_id == claim.claimant_user_id,
                Claim.id != claim.id,
                Claim.status.in_(ACTIVE_CLAIM_STATUSES),
                same_target,
            )
            .limit(1)
        )
    )


async def claim_turns(
    session: AsyncSession, claim: Claim, role: str, entries: list
) -> tuple[ThreadTurns, TurnInfo]:
    thread = compute_turns(
        claim, entries, int(await get_setting(session, "thread_max_rounds_per_side"))
    )
    late_ok = is_late_reply(claim, role, thread.entry_counts) and not (
        await newer_active_claim(session, claim)
    )
    days = int(await get_setting(session, "thread_turn_window_days"))
    return thread, turn_info(claim, role, thread, turn_days=days, late_reply_ok=late_ok)


class ClaimsService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)

    async def file_claim(
        self,
        user: User,
        *,
        title: str,
        type_code: str | None,
        direction: str | None,
        target_type: str,
        target_value: str,
        target_provider: str | None,
        platform: str | None,
        incident_date: date,
        amount: Decimal | None,
        text: str,
        evidence_ids: list[uuid.UUID],
        order_id: uuid.UUID | None = None,
        carrier_code: str | None = None,
        as_store: bool = False,
        timeline: list[dict] | None = None,
        related_claim_id: uuid.UUID | None = None,
        ip: str | None = None,
    ) -> Claim:
        if "filing_suspended" in await active_kinds(self.s, user.id):
            raise ForbiddenError(
                "filing claims is suspended on your account", code="filing_suspended"
            )
        direction = direction or "buyer_to_seller"
        if direction == "seller_to_buyer" and not await can_report_buyers(self.s, user):
            raise ForbiddenError("only verified stores can report buyers", code="store_required")
        reporter_role = None
        if direction == "to_delivery":
            reporter_role = await self._delivery_reporter(user, as_store)
            await self._check_delivery_target(target_type, target_value, carrier_code)
        elif target_type == "carrier" or carrier_code:
            raise ValidationFailedError(
                "delivery companies are reported with a delivery report", code="invalid_target"
            )
        ctype = await self._claim_type(type_code, direction) if type_code else None
        if ctype and ctype.reporter_roles and reporter_role not in ctype.reporter_roles:
            who = " or ".join(ctype.reporter_roles)
            raise ValidationFailedError(f"this report is for {who}s", code="invalid_reporter")
        timeline = self._clean_timeline(timeline)
        if incident_date > tunis_today():
            raise ValidationFailedError("incident date is in the future", code="invalid_date")

        evidence = await self.usable_evidence(user.id, evidence_ids)
        photos = sum(1 for e in evidence if e.mime.startswith("image/"))
        if photos < int(await get_setting(self.s, "claim_min_photos")):
            raise ValidationFailedError(
                "a claim needs a photo or a screenshot", code="photo_required"
            )
        required = ctype.required_evidence if ctype else []
        missing = missing_groups(required, {e.kind_code for e in evidence})
        if missing:
            needed = "; ".join(" or ".join(g) for g in missing)
            raise ValidationFailedError(f"missing evidence: {needed}", code="missing_evidence")

        target, _ = await self.identity.add(
            target_type, target_value, target_provider, source="claim"
        )
        target_cluster = await self.identity.cluster_id_of(target.id)
        own_cluster = (
            await self.identity.cluster_id_of(user.phone_identifier_id)
            if user.phone_identifier_id is not None
            else None
        )
        if own_cluster is not None and target_cluster == own_cluster:
            raise ValidationFailedError(
                "you can't file a claim against yourself", code="self_claim"
            )
        company_report = direction == "to_delivery" and target_type == "carrier"
        if not company_report and any(
            is_same_incident(earlier, incident_date, order_id)
            for earlier in await self.active_claims_on_cluster(user.id, target_cluster)
        ):
            raise ConflictError(
                "you already have an open claim about this incident (same day, same order)",
                code="duplicate_claim",
            )

        if order_id is not None:
            order = await self.s.get(Order, order_id)
            fits = order is not None and (
                (
                    order.seller_user_id == user.id
                    and (
                        order.carrier_code == carrier_code
                        if direction == "to_delivery"
                        else order.buyer_identifier_id == target.id
                    )
                )
                or (
                    direction == "buyer_to_seller"
                    and (
                        order.buyer_user_id == user.id
                        or order.buyer_identifier_id == user.phone_identifier_id
                    )
                    and await self._store_cluster(order) == target_cluster
                )
            )
            if not fits:
                raise ValidationFailedError("order not found for this target", code="invalid_order")
        elif direction == "seller_to_buyer":
            await self._buyer_report_basis(user, target.id)
        if related_claim_id is not None:
            related = await self.s.get(Claim, related_claim_id)
            if related is None or await party_role(self.s, user, related) is None:
                raise ValidationFailedError("related claim not found", code="invalid_related")
        platform = platform or await self._platform_of(target.id)
        if platform and await self.s.get(Platform, platform) is None:
            raise ValidationFailedError(f"unknown platform: {platform}", code="invalid_platform")

        per_day = await get_setting(self.s, "claims_per_user_per_day")
        await hit(self.redis, daily_claims_key(user.id), per_day, DAILY_CLAIMS_WINDOW)

        claim = Claim(
            title=" ".join(title.split()),
            claim_type_code=ctype.code if ctype else None,
            classified_by="user" if ctype else None,
            direction=direction,
            claimant_user_id=user.id,
            target_identifier_id=target.id,
            target_cluster_id=target_cluster,
            platform_code=platform,
            incident_date=incident_date,
            amount=amount,
            order_id=order_id,
            carrier_code=carrier_code if direction == "to_delivery" else None,
            reporter_role=reporter_role,
            related_claim_id=related_claim_id,
            timeline=timeline,
            visibility="private",
            filed_ip_hash=self.crypto.hmac("ip", ip) if ip else None,
        )
        self.s.add(claim)
        await self.s.flush()

        entry = ClaimEntry(
            claim_id=claim.id,
            author_user_id=user.id,
            role="claimant",
            entry_type="opening",
            round=0,
            text=text.strip(),
        )
        self.s.add(entry)
        await self.s.flush()
        for ev in evidence:
            ev.entry_id = entry.id
        self.s.add(OutboxJob(job_type="claim.submitted", payload={"claim_id": str(claim.id)}))
        from app.services.identity.evidence_links import propose_for_claim

        await propose_for_claim(self.s, self.identity.crypto, claim, evidence)
        reported_store = await self.s.scalar(
            select(Profile.id).where(
                Profile.identifier_id == target.id,
                Profile.platform_code != NATIVE_PLATFORM,
            )
        )
        if reported_store:
            self.s.add(
                OutboxJob(job_type="profile.snapshot", payload={"profile_id": str(reported_store)})
            )
        await self.s.flush()
        await self.s.refresh(claim)
        return claim

    async def daily_filing(self, user: User) -> DailyFiling:
        per_day = int(await get_setting(self.s, "claims_per_user_per_day"))
        count, left = await used(self.redis, daily_claims_key(user.id), DAILY_CLAIMS_WINDOW)
        return DailyFiling(filed_today=min(count, per_day), per_day=per_day, resets_in_seconds=left)

    async def _buyer_report_basis(self, user: User, target_id: uuid.UUID) -> None:
        if await can_report_buyer_without_order(self.s, user):
            return
        on_record = await self.s.scalar(
            select(Order.id)
            .where(Order.seller_user_id == user.id, Order.buyer_identifier_id == target_id)
            .limit(1)
        )
        if on_record is not None:
            return
        days = int(await get_setting(self.s, "buyer_report_min_ownership_days"))
        err = ForbiddenError(
            f"record the order with this number first: without an order, a store reports "
            f"buyers once it is {days} days old",
            code="buyer_report_needs_order",
        )
        err.extra = {"min_days": days}
        raise err

    async def _delivery_reporter(self, user: User, as_store: bool) -> str:
        if as_store and not await has_verified_store(self.s, user):
            raise ForbiddenError("verify your store to report as a store", code="store_required")
        return "store" if as_store else "buyer"

    async def _check_delivery_target(
        self, target_type: str, target_value: str, carrier_code: str | None
    ) -> None:
        carrier = await self.s.get(Carrier, carrier_code) if carrier_code else None
        if carrier is None or not carrier.active:
            raise ValidationFailedError("which delivery company?", code="invalid_carrier")
        if target_type == "carrier":
            if target_value.strip().lower() != carrier.code:
                raise ValidationFailedError("target must be that company", code="invalid_target")
        elif target_type != "phone":
            raise ValidationFailedError(
                "report the company or the agent's phone number", code="invalid_target"
            )

    @staticmethod
    def _clean_timeline(timeline: list[dict] | None) -> list[dict] | None:
        if not timeline:
            return None
        if len(timeline) > 30:
            raise ValidationFailedError("30 events at most", code="invalid_timeline")
        out = []
        for item in timeline:
            try:
                at = datetime.fromisoformat(str(item["at"]))
            except (KeyError, ValueError) as exc:
                raise ValidationFailedError(
                    "each event needs a date", code="invalid_timeline"
                ) from exc
            event = " ".join(str(item.get("event", "")).split())
            if not 1 <= len(event) <= 300:
                raise ValidationFailedError(
                    "each event needs a short text", code="invalid_timeline"
                )
            out.append({"at": at.isoformat(timespec="minutes"), "event": event})
        return sorted(out, key=lambda e: e["at"])

    async def _store_cluster(self, order: Order) -> uuid.UUID | None:
        store = await self.s.get_one(Profile, order.store_profile_id)
        return await self.identity.cluster_id_of(store.identifier_id)

    async def _claim_type(self, code: str, direction: str) -> ClaimType:
        ctype = await self.s.get(ClaimType, code)
        if ctype is None or not ctype.active:
            raise ValidationFailedError(f"unknown claim type: {code}", code="invalid_type")
        if ctype.direction not in (direction, "either"):
            raise ValidationFailedError(
                "this claim type doesn't fit who is reporting whom", code="invalid_direction"
            )
        return ctype

    async def usable_evidence(
        self, user_id: uuid.UUID, evidence_ids: list[uuid.UUID]
    ) -> list[Evidence]:
        ids = list(dict.fromkeys(evidence_ids))
        if not ids:
            raise ValidationFailedError("evidence is required", code="missing_evidence")
        if len(ids) > MAX_EVIDENCE_PER_ENTRY:
            raise ValidationFailedError("too many evidence files", code="too_much_evidence")
        rows = list(
            await self.s.scalars(select(Evidence).where(Evidence.id.in_(ids)).with_for_update())
        )
        on_tickets = set(
            await self.s.scalars(
                select(TicketAttachment.evidence_id).where(TicketAttachment.evidence_id.in_(ids))
            )
        )
        usable = [
            e
            for e in rows
            if e.uploader_user_id == user_id
            and e.status == "uploaded"
            and e.entry_id is None
            and e.id not in on_tickets
        ]
        if len(usable) != len(ids):
            raise ValidationFailedError(
                "some evidence is missing, not uploaded, or already used",
                code="evidence_invalid",
            )
        no_product = [str(e.id) for e in usable if await product_photo.shows_no_product(self.s, e)]
        if no_product:
            raise ValidationFailedError(
                f"a photo of the item shows no product: {', '.join(no_product)}",
                code="not_a_product_photo",
            )
        return usable

    async def newer_active_claim(self, claim: Claim) -> bool:
        return await newer_active_claim(self.s, claim)

    async def late_reply_blocked(self, claim: Claim, role: str, counts: dict[str, int]) -> bool:
        return is_late_reply(claim, role, counts) and await self.newer_active_claim(claim)

    async def active_claims_on_cluster(
        self, user_id: uuid.UUID, cluster_id: uuid.UUID, exclude: uuid.UUID | None = None
    ) -> list[Claim]:
        stmt = (
            select(Claim)
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .where(
                Claim.claimant_user_id == user_id,
                Claim.status.in_(ACTIVE_CLAIM_STATUSES),
                IdentifierLink.cluster_id == cluster_id,
            )
            .order_by(Claim.created_at.desc())
        )
        if exclude is not None:
            stmt = stmt.where(Claim.id != exclude)
        return list(await self.s.scalars(stmt))

    async def open_dispute_besides(self, claim: Claim) -> Claim | None:
        if claim.direction == "to_delivery" and claim.carrier_code:
            return None
        cluster_id = await self.identity.cluster_id_of(claim.target_identifier_id)
        others = await self.active_claims_on_cluster(
            claim.claimant_user_id, cluster_id, exclude=claim.id
        )
        return others[0] if others else None

    async def check_open_on_target(
        self,
        user: User,
        target_type: str,
        target_value: str,
        target_provider: str | None,
        incident_date: date | None,
        order_id: uuid.UUID | None,
    ) -> tuple[Claim | None, bool]:
        if target_type == "carrier":
            return None, False
        found = [await self.identity.find(target_type, target_value, target_provider)]
        phone = resolve(target_type, target_value, target_provider).normalized.linked_phone
        if phone:
            found.append(await self.identity.find("phone", phone))
        clusters = {await self.identity.cluster_id_of(i.id) for i in found if i is not None}
        open_claims: list[Claim] = []
        for cluster_id in clusters:
            open_claims += await self.active_claims_on_cluster(user.id, cluster_id)
        open_claims.sort(key=lambda c: c.created_at, reverse=True)
        double = incident_date is not None and any(
            is_same_incident(c, incident_date, order_id) for c in open_claims
        )
        return (open_claims[0] if open_claims else None), double

    async def _platform_of(self, identifier_id: uuid.UUID) -> str | None:
        return await self.s.scalar(
            select(Profile.platform_code).where(Profile.identifier_id == identifier_id)
        )

    async def detail(self, user: User, claim_id: uuid.UUID) -> ClaimDetail:
        claim = await self.s.get(Claim, claim_id)
        if claim is None:
            raise NotFoundError("claim not found")
        role = await party_role(self.s, user, claim)
        if role is None and is_staff(user) and user.status == "active":
            role = "staff"
        if role is None:
            raise NotFoundError("claim not found")

        all_entries = list(
            await self.s.scalars(
                select(ClaimEntry)
                .where(ClaimEntry.claim_id == claim.id)
                .order_by(ClaimEntry.created_at, ClaimEntry.id)
            )
        )
        entries = all_entries
        if role != "staff":
            entries = [
                e for e in entries if e.status == "visible" and e.entry_type != "moderator_note"
            ]
        hidden = content_hidden_for(claim, role)
        if hidden:
            entries = []
        thread, turn = await self.turns_for(claim, role, all_entries)
        open_resolution = await self.s.scalar(
            select(ClaimResolution).where(
                ClaimResolution.claim_id == claim.id,
                ClaimResolution.accepted_at.is_(None),
                ClaimResolution.cancelled_at.is_(None),
            )
        )
        can_propose = (
            role in ("claimant", "respondent")
            and claim.status in OPEN_STATUSES
            and (open_resolution is None or open_resolution.proposed_role == role)
        )
        can_answer, can_withdraw = proposal_rights(claim, role, None if hidden else open_resolution)
        evidence: dict[uuid.UUID, list[Evidence]] = {}
        if entries:
            rows = await self.s.scalars(
                select(Evidence)
                .where(Evidence.entry_id.in_([e.id for e in entries]))
                .order_by(Evidence.created_at)
            )
            for ev in rows:
                evidence.setdefault(ev.entry_id, []).append(ev)
        title_withheld, withheld_entries = (
            (False, []) if hidden else await withheld_parts(self.s, claim, entries)
        )
        return ClaimDetail(
            claim,
            entries,
            evidence,
            role,
            content_hidden=hidden,
            open_resolution=None if hidden else open_resolution,
            allowed_entry_types=turn.allowed,
            can_propose=can_propose,
            turn=turn,
            entry_slots={e.id: thread.slots[e.id] for e in entries if e.id in thread.slots},
            can_answer_proposal=can_answer,
            can_withdraw_proposal=can_withdraw,
            public_title_withheld=title_withheld,
            public_withheld_entry_ids=withheld_entries,
            order=await self.s.get(Order, claim.order_id)
            if claim.order_id and not hidden
            else None,
        )

    async def turns_for(
        self, claim: Claim, role: str, entries: list
    ) -> tuple[ThreadTurns, TurnInfo]:
        return await claim_turns(self.s, claim, role, entries)

    async def filed_by(self, user: User) -> list[Claim]:
        return list(
            await self.s.scalars(
                select(Claim)
                .where(Claim.claimant_user_id == user.id)
                .order_by(Claim.created_at.desc())
            )
        )

    async def against(self, user: User) -> list[Claim]:
        candidates = list(
            await self.s.scalars(
                select(Claim).where(candidate_target_ids(user)).order_by(Claim.created_at.desc())
            )
        )
        roles = await party_roles(self.s, user, candidates)
        return [c for c in candidates if roles[c.id] == "respondent"]
