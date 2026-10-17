"""Filing and reading claims.

Claims are free-form: a title + what happened + evidence. The type is optional:
the user may pick one (then its required evidence applies), otherwise the claim is
unclassified until the AI (step 5) or a moderator classifies it.

Rules enforced here (the DB triggers are the last line of defence):
- only stores (verified sellers) can report buyers
- evidence: the claimant's own, uploaded, unused; at least one; if a type is
  picked, it must cover every required group of that type
- no claims against yourself (your phone, or anything in its cluster)
- one active claim per reporter, target cluster, incident day and order (a real double is
  refused); another incident on the same target is allowed while an earlier claim is still
  open, and the reporter is told about that open claim (CLM-1: said, never blocked)
- daily claim limit per user (counted only once every check has passed)
- every claim starts private (anyone with an account can file: no "established
  reporters"); it is published by the automatic checks (public states "Non vérifié" /
  "Revue finale", services/ai/fasttrack.py) or by a moderator ("Vérifié"); old
  "pending_public" rows stay readable (counted as under review)
- the respondent sees that a claim exists, but its content (title, storyline,
  amount, entries) only once it is public
"""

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
from app.services.auth import ForbiddenError
from app.services.identity.service import IdentityService, resolve
from app.services.my_store import NATIVE_PLATFORM
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import candidate_target_ids, party_role
from app.services.permissions import can_report_buyers, has_verified_store, is_staff
from app.services.public_disputes import withheld_parts
from app.services.sanctions import active_kinds
from app.services.settings import get_setting
from app.services.turns import ThreadTurns, TurnInfo, compute_turns, proposal_rights, turn_info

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
    # Whose turn it is, until when, what the viewer can write (services/turns.py), the turn
    # and slot of each shown entry, and what the viewer may do with an open settlement
    # proposal (answer it = Accept / Decline, or take back their own).
    turn: TurnInfo | None = None
    entry_slots: dict[uuid.UUID, tuple[int, str]] = field(default_factory=dict)
    can_answer_proposal: bool = False
    can_withdraw_proposal: bool = False
    # Public disputes: texts that never go public because they use a label word (the
    # author is told; services/public_disputes.py withheld_parts).
    public_title_withheld: bool = False
    public_withheld_entry_ids: list[uuid.UUID] = field(default_factory=list)


def missing_groups(required: list[list[str]], kinds: set[str]) -> list[list[str]]:
    return [group for group in required if not kinds.intersection(group)]


# The daily filing limit (setting claims_per_user_per_day): one fixed 24-hour window per account,
# counted when a claim is filed.
DAILY_CLAIMS_WINDOW = 86_400


def daily_claims_key(user_id: uuid.UUID) -> str:
    return f"claims:{user_id}"


@dataclass(frozen=True)
class DailyFiling:
    """Where an account stands with the daily limit (the claim window's "Limite du jour")."""

    filed_today: int  # claims counted in the current window (capped at the limit)
    per_day: int  # the setting claims_per_user_per_day
    resets_in_seconds: int | None  # when the window ends; None when nothing was filed in it


def content_hidden_for(claim: Claim, role: str) -> bool:
    """Before moderation made it public, the respondent sees only that a claim exists
    (the text isn't moderated, the evidence isn't redacted yet)."""
    return role == "respondent" and claim.visibility != "public"


def is_same_incident(earlier: Claim, incident_date: date, order_id: uuid.UUID | None) -> bool:
    """A real double: the same day and the same order (none = none) as an open claim of the same
    reporter on the same target. Another day or another order is another incident (CLM-1)."""
    return earlier.incident_date == incident_date and earlier.order_id == order_id


def is_late_reply(claim: Claim, role: str, counts: dict[str, int]) -> bool:
    """The respondent's first answer on a claim the system closed as "Not answered"."""
    return (
        role == "respondent"
        and claim.status == "unanswered"
        and claim.outcome_set_by is None
        and counts.get("respondent", 0) == 0
    )


# The thread rules (turns, the ajout, deadlines) live in services/turns.py.


async def newer_active_claim(session: AsyncSession, claim: Claim) -> bool:
    """One active claim per reporter and target (same rule as filing): reopening a closed claim
    must not collide with a claim filed after it was closed."""
    if claim.carrier_code and claim.direction == "to_delivery":
        return False  # company reports: several may be open at once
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
    """The thread's turns and what `role` may do now (rules: services/turns.py), a late answer
    included. entries: every entry of the claim (hidden ones and staff notes included)."""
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
        own_cluster = await self.identity.cluster_id_of(user.phone_identifier_id)
        if target_cluster == own_cluster:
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
        # Numbers / store links already read in these files -> suggested identity links for a
        # moderator (services/identity/evidence_links.py; never fails the filing).
        from app.services.identity.evidence_links import propose_for_claim

        await propose_for_claim(self.s, self.identity.crypto, claim, evidence)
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

    async def daily_filing(self, user: User) -> DailyFiling:
        """How many claims this account filed in the current window of the daily limit (the same
        counter `file_claim` uses; nothing is counted here)."""
        per_day = int(await get_setting(self.s, "claims_per_user_per_day"))
        count, left = await used(self.redis, daily_claims_key(user.id), DAILY_CLAIMS_WINDOW)
        return DailyFiling(filed_today=min(count, per_day), per_day=per_day, resets_in_seconds=left)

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
        # A ticket's proof stays with its ticket (private to staff): never reused in a claim.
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
        return usable

    async def newer_active_claim(self, claim: Claim) -> bool:
        """See the module's `newer_active_claim`."""
        return await newer_active_claim(self.s, claim)

    async def late_reply_blocked(self, claim: Claim, role: str, counts: dict[str, int]) -> bool:
        """A late reply would reopen this claim, but the claimant has a newer open claim
        on the same target: the reply belongs in that one."""
        return is_late_reply(claim, role, counts) and await self.newer_active_claim(claim)

    async def active_claims_on_cluster(
        self, user_id: uuid.UUID, cluster_id: uuid.UUID, exclude: uuid.UUID | None = None
    ) -> list[Claim]:
        """The reporter's own open claims on this target's cluster, newest first."""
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
        """CLM-1: the reporter's other claim on the same target that is still open, if any (said
        to them when they file another one, never blocked: it may be another order or another
        problem). Delivery-company reports are left out: several parcels can be open at once."""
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
        """Before filing (the window's step 1): (the reporter's open claim on this target or None,
        whether filing with this day and order would be a real double). Creates nothing."""
        if target_type == "carrier":
            return None, False
        # A wallet nobody reported yet is not in the graph, but its phone number may be (filing
        # would link them): look at both.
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
        )

    async def turns_for(
        self, claim: Claim, role: str, entries: list
    ) -> tuple[ThreadTurns, TurnInfo]:
        """See the module's `claim_turns`."""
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
        """Self-check: every claim the user answers for (incl. dismissed): their number
        and its wallets, their stores (claims of their ownership period), the delivery
        companies they represent. Content of claims not public yet: see content_hidden_for."""
        candidates = await self.s.scalars(
            select(Claim).where(candidate_target_ids(user)).order_by(Claim.created_at.desc())
        )
        return [c for c in candidates if await party_role(self.s, user, c) == "respondent"]
