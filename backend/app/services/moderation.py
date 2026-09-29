"""Claim moderation: the review queue and everything a moderator decides.

- Queue: claims waiting for review, oldest first, with flags that help triage.
  Moderators never see claims they're a party to.
- Assignment: opening a case assigns it for a while, so two moderators don't
  work the same claim.
- Approve: the claim becomes reviewed (public facts), the response window starts,
  the reported side is notified. Optionally classify it at the same time.
- Approve publishes the reviewed (blurred) evidence copies to the other party, and is
  refused while some evidence still needs a blur review.
- Ask the claimant for more evidence instead of dismissing (the claim waits for them).
- Classify, private notes (staff only), hide abusive entries (reason required).
- Dismissals and contested outcomes: services/outcomes.py (reason required).
- Queue stages: submitted (to review), evidence_requested (waiting for the claimant),
  disputed (both sides answered: a moderator can record a contested outcome).
- Label words ("scammer"...) in a claim's texts are flagged for the moderator.
Everything is written to the audit log.
"""

import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Claim, ClaimEntry, ClaimType, Evidence
from app.models.identity import Identifier, IdentifierLink
from app.models.system import OutboxJob
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.identity.service import IdentityService
from app.services.inbox import notify_user
from app.services.parties import party_role, respondent_user_ids
from app.services.permissions import is_staff
from app.services.redaction import RedactionService
from app.services.sanctions import active_kinds
from app.services.settings import get_setting

STAGES = ("submitted", "evidence_requested", "disputed")


class AssignedError(AppError):
    status_code = 409
    code = "assigned_to_other"


def find_label_words(texts: list[str], words: list[str]) -> list[str]:
    """Label words used in these texts, as written (lowercased). Latin words match at a
    word start ("scam" finds "scammers"); Arabic ones anywhere (prefixes like al-)."""
    found: dict[str, None] = {}
    haystack = "\n".join(t for t in texts if t).casefold()
    for word in words:
        w = word.strip().casefold()
        if not w:
            continue
        if w.isascii():
            for m in re.finditer(rf"(?<!\w){re.escape(w)}\w*", haystack):
                found[m.group(0)] = None
        elif w in haystack:
            found[w] = None
    return list(found)


@dataclass
class QueueItem:
    claim: Claim
    evidence_count: int
    reused_evidence: int  # files already submitted by someone else
    unprocessed_evidence: int
    other_claims_on_target: int
    label_words_found: list[str] = field(default_factory=list)


@dataclass
class ReporterSummary:
    user_id: uuid.UUID
    account_age_days: int
    claims_by_status: dict[str, int]
    dismissed: int
    active_sanctions: list[str]


@dataclass
class TargetSummary:
    identifier_id: uuid.UUID
    type: str
    display: str
    cluster_size: int
    other_claims_by_status: dict[str, int]


@dataclass
class Case:
    claim: Claim
    entries: list[ClaimEntry]  # all, including hidden ones and staff notes
    evidence: dict[uuid.UUID, list[Evidence]]
    reporter: ReporterSummary
    target: TargetSummary
    # Claims about the same incident (e.g. a buyer's report against the delivery agent
    # linked to a store's "refused parcel" claim), in both directions.
    linked: list[Claim] = field(default_factory=list)
    label_words_found: list[str] = field(default_factory=list)


class ModerationService:
    def __init__(
        self,
        session: AsyncSession,
        crypto: IdentifierCrypto,
        redaction: RedactionService | None = None,
    ):
        self.s = session
        self.identity = IdentityService(session, crypto)
        self._redaction_svc = redaction

    def _redaction(self) -> RedactionService:
        if self._redaction_svc is None:  # CLI / seed: default storage
            from app.core.config import get_settings
            from app.storage import create_s3_client

            self._redaction_svc = RedactionService(
                self.s,
                create_s3_client(),
                create_s3_client(public=True),
                get_settings().s3_bucket_evidence,
            )
        return self._redaction_svc

    def _require_staff(self, mod: User) -> None:
        if not is_staff(mod):
            raise ForbiddenError("not allowed")

    async def _claim(self, mod: User, claim_id: uuid.UUID, lock: bool = False) -> Claim:
        self._require_staff(mod)
        claim = await self.s.get(Claim, claim_id, with_for_update=lock)
        if claim is None:
            raise NotFoundError("claim not found")
        if await party_role(self.s, mod, claim):
            raise ForbiddenError("you're a party to this claim", code="conflict_of_interest")
        return claim

    # ---------- queue ----------

    async def queue(
        self, mod: User, *, mine: bool, limit: int, stage: str = "submitted"
    ) -> list[QueueItem]:
        """Oldest first. Stages: submitted (to review), evidence_requested (waiting for
        the claimant's extra evidence), disputed (answered: record a contested outcome)."""
        self._require_staff(mod)
        if stage not in STAGES:
            raise ValidationFailedError(f"unknown stage: {stage}", code="invalid_stage")
        stmt = select(Claim).where(Claim.claimant_user_id != mod.id).limit(limit)
        if stage == "disputed":
            first_reply = (
                select(func.min(ClaimEntry.created_at))
                .where(ClaimEntry.claim_id == Claim.id, ClaimEntry.role == "respondent")
                .correlate(Claim)
                .scalar_subquery()
            )
            stmt = stmt.where(Claim.status == "disputed").order_by(first_reply, Claim.created_at)
        else:
            requested = Claim.more_evidence_requested_at
            stmt = stmt.where(
                Claim.status == "submitted",
                requested.is_not(None) if stage == "evidence_requested" else requested.is_(None),
            ).order_by(Claim.created_at)
        if mine:
            stmt = stmt.where(Claim.assigned_to == mod.id)
        claims = [c for c in await self.s.scalars(stmt) if not await party_role(self.s, mod, c)]
        words = list(await get_setting(self.s, "label_words"))
        texts: dict[uuid.UUID, list[str]] = {}
        if claims:
            for claim_id, text in await self.s.execute(
                select(ClaimEntry.claim_id, ClaimEntry.text).where(
                    ClaimEntry.claim_id.in_([c.id for c in claims]),
                    ClaimEntry.role != "moderator",
                )
            ):
                texts.setdefault(claim_id, []).append(text)
        items = []
        for c in claims:
            ev = (
                await self.s.execute(
                    select(
                        func.count(),
                        func.count(Evidence.duplicate_of_id),
                        func.count().filter(Evidence.processing_status == "pending"),
                    )
                    .select_from(Evidence)
                    .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
                    .where(ClaimEntry.claim_id == c.id)
                )
            ).one()
            others = await self._claims_on_cluster(c.target_identifier_id, exclude=c.id)
            found = find_label_words([c.title, *texts.get(c.id, [])], words)
            items.append(QueueItem(c, ev[0], ev[1], ev[2], sum(others.values()), found))
        return items

    async def _claims_on_cluster(
        self, identifier_id: uuid.UUID, exclude: uuid.UUID | None = None
    ) -> dict[str, int]:
        cluster_id = await self.identity.cluster_id_of(identifier_id)
        stmt = (
            select(Claim.status, func.count())
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .where(IdentifierLink.cluster_id == cluster_id)
            .group_by(Claim.status)
        )
        if exclude:
            stmt = stmt.where(Claim.id != exclude)
        return dict((await self.s.execute(stmt)).all())

    # ---------- case ----------

    async def open_case(self, mod: User, claim_id: uuid.UUID) -> Case:
        claim = await self._claim(mod, claim_id, lock=True)
        await self._assign(mod, claim)
        entries = list(
            await self.s.scalars(
                select(ClaimEntry)
                .where(ClaimEntry.claim_id == claim.id)
                .order_by(ClaimEntry.created_at)
            )
        )
        evidence: dict[uuid.UUID, list[Evidence]] = {}
        for ev in await self.s.scalars(
            select(Evidence)
            .where(Evidence.entry_id.in_([e.id for e in entries]))
            .order_by(Evidence.created_at)
        ):
            evidence.setdefault(ev.entry_id, []).append(ev)

        reporter = await self.s.get_one(User, claim.claimant_user_id)
        by_status = dict(
            (
                await self.s.execute(
                    select(Claim.status, func.count())
                    .where(Claim.claimant_user_id == reporter.id)
                    .group_by(Claim.status)
                )
            ).all()
        )
        target = await self.s.get_one(Identifier, claim.target_identifier_id)
        cluster_id = await self.identity.cluster_id_of(target.id)
        cluster_size = await self.s.scalar(
            select(func.count())
            .select_from(IdentifierLink)
            .where(IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None))
        )
        await self.s.flush()
        linked = list(
            await self.s.scalars(
                select(Claim).where(
                    (Claim.related_claim_id == claim.id) | (Claim.id == claim.related_claim_id)
                )
            )
        )
        words = list(await get_setting(self.s, "label_words"))
        return Case(
            linked=linked,
            label_words_found=find_label_words(
                [claim.title, *(e.text for e in entries if e.role != "moderator")], words
            ),
            claim=claim,
            entries=entries,
            evidence=evidence,
            reporter=ReporterSummary(
                user_id=reporter.id,
                account_age_days=(datetime.now(UTC) - reporter.created_at).days,
                claims_by_status=by_status,
                dismissed=by_status.get("removed_by_moderation", 0),
                active_sanctions=sorted(await active_kinds(self.s, reporter.id)),
            ),
            target=TargetSummary(
                identifier_id=target.id,
                type=target.type_code,
                display=target.display_hint,
                cluster_size=cluster_size or 1,
                other_claims_by_status=await self._claims_on_cluster(target.id, exclude=claim.id),
            ),
        )

    async def _assign(self, mod: User, claim: Claim) -> None:
        if claim.status != "submitted":
            return  # only the intake review needs exclusive assignment
        minutes = int(await get_setting(self.s, "moderation_assignment_minutes"))
        now = datetime.now(UTC)
        if (
            claim.assigned_to not in (None, mod.id)
            and claim.assigned_at is not None
            and claim.assigned_at > now - timedelta(minutes=minutes)
        ):
            raise AssignedError("another moderator is reviewing this claim")
        claim.assigned_to, claim.assigned_at = mod.id, now

    # ---------- decisions ----------

    async def approve(
        self,
        mod: User,
        claim_id: uuid.UUID,
        type_code: str | None,
        note: str | None,
        *,
        target_confirmed: bool = False,
    ) -> Claim:
        """The reported side then sees the claim and its evidence (originals), so the
        moderator must confirm the reported number/store really appears in the evidence
        (a mistyped number would otherwise show the evidence to a stranger)."""
        claim = await self._claim(mod, claim_id, lock=True)
        if claim.status != "submitted":
            raise AppError("already reviewed", code="claim_not_open")
        if not target_confirmed:
            raise ValidationFailedError(
                "confirm that the reported number or store appears in the evidence",
                code="confirm_target",
            )
        await self._assign(mod, claim)
        if type_code:
            await self._set_type(claim, type_code)
        ctype = (
            await self.s.get(ClaimType, claim.claim_type_code) if claim.claim_type_code else None
        )
        days = (
            ctype.response_window_days
            if ctype
            else int(await get_setting(self.s, "default_response_window_days"))
        )
        now = datetime.now(UTC)
        claim.status = "awaiting_response"
        claim.visibility = "public"
        claim.response_deadline = now + timedelta(days=days)
        claim.reviewed_by, claim.reviewed_at = mod.id, now
        claim.assigned_to = claim.assigned_at = None
        claim.more_evidence_requested_at = None
        if note:
            self._note(mod, claim, note)
        self.s.add(OutboxJob(job_type="claim.approved", payload={"claim_id": str(claim.id)}))
        payload = {"claim_id": str(claim.id)}
        await notify_user(self.s, claim.claimant_user_id, "claim.approved", payload)
        for user_id in await respondent_user_ids(self.s, claim):
            await notify_user(self.s, user_id, "claim.approved", payload)
        audit(
            self.s,
            mod.id,
            "claim.approve",
            "claim",
            claim.id,
            {"type": claim.claim_type_code, "response_days": days, "target_confirmed": True},
        )
        await self.s.flush()
        return claim

    async def request_evidence(self, mod: User, claim_id: uuid.UUID, note: str) -> Claim:
        """Instead of dismissing: tell the claimant what's missing. The claim waits in
        the evidence_requested stage until they add a correction with evidence."""
        claim = await self._claim(mod, claim_id, lock=True)
        if claim.status != "submitted":
            raise AppError("already reviewed", code="claim_not_open")
        await self._assign(mod, claim)
        claim.more_evidence_note = note.strip()
        claim.more_evidence_requested_at = datetime.now(UTC)
        claim.assigned_to = claim.assigned_at = None
        await notify_user(
            self.s, claim.claimant_user_id, "claim.evidence_requested", {"claim_id": str(claim.id)}
        )
        audit(
            self.s,
            mod.id,
            "claim.request_evidence",
            "claim",
            claim.id,
            {"note": claim.more_evidence_note},
        )
        await self.s.flush()
        return claim

    async def classify(self, mod: User, claim_id: uuid.UUID, type_code: str) -> Claim:
        claim = await self._claim(mod, claim_id, lock=True)
        old = claim.claim_type_code
        await self._set_type(claim, type_code)
        audit(self.s, mod.id, "claim.classify", "claim", claim.id, {"from": old, "to": type_code})
        await self.s.flush()
        return claim

    async def _set_type(self, claim: Claim, type_code: str) -> None:
        ctype = await self.s.get(ClaimType, type_code)
        if ctype is None or not ctype.active:
            raise ValidationFailedError(f"unknown claim type: {type_code}", code="invalid_type")
        if ctype.direction not in (claim.direction, "either"):
            raise ValidationFailedError(
                "this type doesn't fit who reported whom", code="invalid_direction"
            )
        claim.claim_type_code = ctype.code
        claim.classified_by = "moderator"

    async def add_note(self, mod: User, claim_id: uuid.UUID, text: str) -> ClaimEntry:
        claim = await self._claim(mod, claim_id)
        entry = self._note(mod, claim, text)
        audit(self.s, mod.id, "claim.note", "claim", claim.id)
        await self.s.flush()
        return entry

    def _note(self, mod: User, claim: Claim, text: str) -> ClaimEntry:
        entry = ClaimEntry(
            claim_id=claim.id,
            author_user_id=mod.id,
            role="moderator",
            entry_type="moderator_note",
            round=0,
            text=text.strip(),
        )
        self.s.add(entry)
        return entry

    async def hide_entry(self, mod: User, entry_id: uuid.UUID, reason: str) -> ClaimEntry:
        entry = await self.s.get(ClaimEntry, entry_id, with_for_update=True)
        if entry is None:
            raise NotFoundError("entry not found")
        claim = await self._claim(mod, entry.claim_id, lock=True)
        if entry.entry_type == "opening":
            raise AppError(
                "the opening claim can't be hidden; dismiss the claim instead",
                code="cannot_hide_opening",
            )
        entry.status = "hidden_by_moderation"
        if entry.role == "respondent" and claim.status == "disputed":
            still_answered = await self.s.scalar(
                select(ClaimEntry.id)
                .where(
                    ClaimEntry.claim_id == claim.id,
                    ClaimEntry.role == "respondent",
                    ClaimEntry.status == "visible",
                    ClaimEntry.id != entry.id,
                )
                .limit(1)
            )
            if not still_answered:
                # Its only answer is hidden: the claim waits for an answer again.
                claim.status = "awaiting_response"
                floor = datetime.now(UTC) + timedelta(hours=48)
                if claim.response_deadline is None or claim.response_deadline < floor:
                    claim.response_deadline = floor
                self.s.add(
                    OutboxJob(job_type="claim.entry_added", payload={"claim_id": str(claim.id)})
                )
        audit(self.s, mod.id, "claim.hide_entry", "claim_entry", entry.id, {"reason": reason})
        await self.s.flush()
        return entry
