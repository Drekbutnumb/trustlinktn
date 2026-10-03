"""Filing and reading claims.

Claims are free-form: a title + what happened + evidence. The type is optional:
the user may pick one (then its required evidence applies), otherwise the claim is
unclassified until the AI (step 5) or a moderator classifies it.

Rules enforced here (the DB triggers are the last line of defence):
- only stores (verified sellers) can report buyers
- evidence: the claimant's own, uploaded, unused; at least one; if a type is
  picked, it must cover every required group of that type
- no claims against yourself (your phone, or anything in its cluster)
- one active claim per reporter against the same target cluster
- daily claim limit per user (counted only once every check has passed)
- visibility: "pending_public" (count + type shown as under review) only for
  established reporters; otherwise private until a moderator reviews it
- the respondent sees that a claim exists, but its content (title, storyline,
  amount, entries) only once a moderator made it public
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from redis.asyncio import Redis
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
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
from app.models.system import OutboxJob
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.credibility import score_of as credibility_score
from app.services.identity.service import IdentityService
from app.services.my_store import NATIVE_PLATFORM
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import candidate_target_ids, party_role
from app.services.permissions import can_report_buyers, has_verified_store, is_staff
from app.services.sanctions import active_kinds
from app.services.settings import get_setting

MAX_EVIDENCE_PER_ENTRY = 20
HIDDEN_TITLE = "Claim under review"
HIDDEN_TITLE_CLOSED = "Claim not published"  # dismissed before publication


def hidden_title(claim: Claim) -> str:
    return HIDDEN_TITLE if claim.status == "submitted" else HIDDEN_TITLE_CLOSED


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


@dataclass
class ClaimDetail:
    claim: Claim
    entries: list[ClaimEntry]
    evidence: dict[uuid.UUID, list[Evidence]]  # by entry id
    viewer_role: str  # claimant | respondent | staff
    # The respondent sees only that a claim exists until a moderator made it public.
    content_hidden: bool = False
    open_resolution: ClaimResolution | None = None
    # What the viewer can post now (response / rebuttal / correction), and whether
    # they can propose a settlement.
    allowed_entry_types: list[str] = field(default_factory=list)
    can_propose: bool = False


def missing_groups(required: list[list[str]], kinds: set[str]) -> list[list[str]]:
    return [group for group in required if not kinds.intersection(group)]


def content_hidden_for(claim: Claim, role: str) -> bool:
    """Before moderation made it public, the respondent sees only that a claim exists
    (the text isn't moderated, the evidence isn't redacted yet)."""
    return role == "respondent" and claim.visibility != "public"


def is_late_reply(claim: Claim, role: str, counts: dict[str, int]) -> bool:
    """The respondent's first answer on a claim the system closed as "Not answered"."""
    return (
        role == "respondent"
        and claim.status == "unanswered"
        and claim.outcome_set_by is None
        and counts.get("respondent", 0) == 0
    )


def entry_types_allowed(
    claim: Claim,
    role: str,
    counts: dict[str, int],
    max_rounds: int | None,
    newer_claim_open: bool = False,
) -> list[str]:
    """The thread rules in one place (ThreadService enforces them, the claim view shows
    them). counts = entries per role, the opening entry excluded; max_rounds None = no cap.
    newer_claim_open: the claimant filed a newer claim on the same target after this one
    closed as "Not answered", so a late reply can't reopen it (see late_reply_blocked)."""
    mine = counts.get(role, 0)
    if role not in ("claimant", "respondent"):
        return []
    if max_rounds is not None and mine >= max_rounds:
        return []
    if role == "respondent":
        if claim.status in OPEN_STATUSES:
            return ["response" if mine == 0 else "rebuttal"]
        # Late reply: a system "Not answered" reopens when the respondent answers.
        if is_late_reply(claim, role, counts) and not newer_claim_open:
            return ["response"]
        return []
    if claim.status in OPEN_STATUSES:
        return ["correction", "rebuttal"] if counts.get("respondent", 0) else ["correction"]
    # A moderator asked for more evidence before approving.
    if claim.status == "submitted" and claim.more_evidence_requested_at is not None:
        return ["correction"]
    return []


class ClaimsService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.identity = IdentityService(session, crypto)

    # ---------- filing ----------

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
        required = ctype.required_evidence if ctype else []
        missing = missing_groups(required, {e.kind_code for e in evidence})
        if missing:
            needed = "; ".join(" or ".join(g) for g in missing)
            raise ValidationFailedError(f"missing evidence: {needed}", code="missing_evidence")

        target, _ = await self.identity.add(
            target_type, target_value, target_provider, source="claim"
        )
        target_cluster = await self.identity.cluster_id_of(target.id)
        own_cluster = await self.identity.cluster_id_of(user.phone_identifier_id)
        if target_cluster == own_cluster:
            raise ValidationFailedError(
                "you can't file a claim against yourself", code="self_claim"
            )
        company_report = direction == "to_delivery" and target_type == "carrier"
        if not company_report and await self._has_active_claim_on_cluster(user.id, target_cluster):
            raise ConflictError(
                "you already have an active claim against this target", code="duplicate_claim"
            )

        if order_id is not None:
            order = await self.s.get(Order, order_id)
            fits = order is not None and (
                # the store's own order: about its buyer, or its delivery company
                (
                    order.seller_user_id == user.id
                    and (
                        order.carrier_code == carrier_code
                        if direction == "to_delivery"
                        else order.buyer_identifier_id == target.id
                    )
                )
                # the buyer's own order, about the store that recorded it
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
        if related_claim_id is not None:
            related = await self.s.get(Claim, related_claim_id)
            if related is None or await party_role(self.s, user, related) is None:
                raise ValidationFailedError("related claim not found", code="invalid_related")
        platform = platform or await self._platform_of(target.id)
        if platform and await self.s.get(Platform, platform) is None:
            raise ValidationFailedError(f"unknown platform: {platform}", code="invalid_platform")

        # Counted last: a refused attempt doesn't use up the daily limit.
        per_day = await get_setting(self.s, "claims_per_user_per_day")
        await hit(self.redis, f"claims:{user.id}", per_day, 86_400)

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
            visibility="pending_public" if await self._is_established(user) else "private",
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
        reported_store = await self.s.scalar(
            select(Profile.id).where(
                Profile.identifier_id == target.id,
                # a store born here has no page elsewhere to read: nothing to snapshot
                Profile.platform_code != NATIVE_PLATFORM,
            )
        )
        if reported_store:  # snapshot the store + index its photos (proof, photo facts)
            self.s.add(
                OutboxJob(job_type="profile.snapshot", payload={"profile_id": str(reported_store)})
            )
        await self.s.flush()
        await self.s.refresh(claim)
        return claim

    async def _delivery_reporter(self, user: User, as_store: bool) -> str:
        if as_store and not await has_verified_store(self.s, user):
            raise ForbiddenError("verify your store to report as a store", code="store_required")
        return "store" if as_store else "buyer"

    async def _check_delivery_target(
        self, target_type: str, target_value: str, carrier_code: str | None
    ) -> None:
        """Against the company (target = carrier) or one of its agents (target = phone)."""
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
        """The storyline: dated events in the reporter's words, sorted."""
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
        usable = [
            e
            for e in rows
            if e.uploader_user_id == user_id and e.status == "uploaded" and e.entry_id is None
        ]
        if len(usable) != len(ids):
            raise ValidationFailedError(
                "some evidence is missing, not uploaded, or already used",
                code="evidence_invalid",
            )
        return usable

    async def newer_active_claim(self, claim: Claim) -> bool:
        """One active claim per reporter and target (same rule as filing): reopening a
        closed claim must not collide with a claim filed after it was closed."""
        if claim.carrier_code and claim.direction == "to_delivery":
            return False  # company reports: several may be open at once
        cluster_id = await self.identity.cluster_id_of(claim.target_identifier_id)
        same_target = or_(
            Claim.target_identifier_id == claim.target_identifier_id,
            Claim.target_identifier_id.in_(
                select(IdentifierLink.identifier_id).where(
                    IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None)
                )
            ),
        )
        return bool(
            await self.s.scalar(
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

    async def late_reply_blocked(self, claim: Claim, role: str, counts: dict[str, int]) -> bool:
        """A late reply would reopen this claim, but the claimant has a newer open claim
        on the same target: the reply belongs in that one."""
        return is_late_reply(claim, role, counts) and await self.newer_active_claim(claim)

    async def _has_active_claim_on_cluster(self, user_id: uuid.UUID, cluster_id: uuid.UUID) -> bool:
        return bool(
            await self.s.scalar(
                select(func.count())
                .select_from(Claim)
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
            )
        )

    async def _platform_of(self, identifier_id: uuid.UUID) -> str | None:
        return await self.s.scalar(
            select(Profile.platform_code).where(Profile.identifier_id == identifier_id)
        )

    async def _is_established(self, user: User) -> bool:
        min_days = await get_setting(self.s, "reporter_established_min_account_days")
        if user.created_at > datetime.now(UTC) - timedelta(days=min_days):
            return False
        removed = await self.s.scalar(
            select(func.count())
            .select_from(Claim)
            .where(
                Claim.claimant_user_id == user.id,
                Claim.status == "removed_by_moderation",
                # A fast-tracked claim pulled back at the final review isn't a dismissal.
                or_(Claim.fast_tracked_at.is_(None), Claim.outcome_code.is_not(None)),
            )
        )
        if removed:
            return False
        min_score = float(await get_setting(self.s, "credibility_min_established"))
        return await credibility_score(self.s, user.id) >= min_score

    # ---------- reading ----------

    async def detail(self, user: User, claim_id: uuid.UUID) -> ClaimDetail:
        claim = await self.s.get(Claim, claim_id)
        if claim is None:
            raise NotFoundError("claim not found")
        role = await party_role(self.s, user, claim)
        if role is None and is_staff(user) and user.status == "active":
            role = "staff"  # a suspended moderator keeps only their own claims
        if role is None:
            raise NotFoundError("claim not found")  # don't reveal it exists

        all_entries = list(
            await self.s.scalars(
                select(ClaimEntry)
                .where(ClaimEntry.claim_id == claim.id)
                .order_by(ClaimEntry.created_at)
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
        counts: dict[str, int] = {}
        for e in all_entries:
            if e.entry_type not in ("opening", "moderator_note"):
                counts[e.role] = counts.get(e.role, 0) + 1
        max_rounds = int(await get_setting(self.s, "thread_max_rounds_per_side"))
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
        evidence: dict[uuid.UUID, list[Evidence]] = {}
        if entries:
            rows = await self.s.scalars(
                select(Evidence)
                .where(Evidence.entry_id.in_([e.id for e in entries]))
                .order_by(Evidence.created_at)
            )
            for ev in rows:
                evidence.setdefault(ev.entry_id, []).append(ev)
        return ClaimDetail(
            claim,
            entries,
            evidence,
            role,
            content_hidden=hidden,
            open_resolution=None if hidden else open_resolution,
            allowed_entry_types=entry_types_allowed(
                claim,
                role,
                counts,
                max_rounds,
                await self.late_reply_blocked(claim, role, counts),
            ),
            can_propose=can_propose,
        )

    async def filed_by(self, user: User) -> list[Claim]:
        return list(
            await self.s.scalars(
                select(Claim)
                .where(Claim.claimant_user_id == user.id)
                .order_by(Claim.created_at.desc())
            )
        )

    async def against(self, user: User) -> list[Claim]:
        """Self-check: every claim the user answers for (incl. dismissed): their number
        and its wallets, their stores (claims of their ownership period), the delivery
        companies they represent. Content of claims not public yet: see content_hidden_for."""
        candidates = await self.s.scalars(
            select(Claim).where(candidate_target_ids(user)).order_by(Claim.created_at.desc())
        )
        return [c for c in candidates if await party_role(self.s, user, c) == "respondent"]
