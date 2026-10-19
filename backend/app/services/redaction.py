"""Moderator redaction tool + who may see which version of an evidence file.

- Suggested boxes (faces, later OCR + AI) must each be confirmed or rejected.
- Moderators can draw extra boxes (confirmed immediately).
- Publishing renders a new image with solid boxes and no metadata, stored
  separately; the original is never modified. Non-image files (PDF, video) are
  published as-is after a moderator looked at them (copy of the original).
- Blurring is an OPTIONAL moderator tool (e.g. a stranger's face); publishing makes a
  blurred copy. Changing a box after publishing re-renders the published copy at once.
- Viewing: the reporter, the reported party and staff see the ORIGINAL (staff access is
  audited). The reported party only once the claim is past moderation (approved), and
  only files of visible entries. Nobody else ever sees the originals. The blurred copy,
  if a moderator made one, can be asked for with variant=redacted.
- Public disputes (claims against stores and delivery companies, services/public_disputes.py):
  the public sees an image only as its published masked copy (redacted_key, after a
  moderator's publish), never the original; so publishing a file of a public dispute is
  the moderator's confirmation of its masking. Those files are in the review list until
  then, closed disputes too.
- The reporter's own boxes (CLM-3, services/reporter_masks.py) are a proposal: while a moderator
  has not adopted or dismissed them (adopt_reporter_masks / dismiss_reporter_masks), the file is
  not reviewed: it is not published from them, alone or with the claim's other files.
- Staff who are a party to the claim are treated as a party (conflict of interest).
"""

import asyncio
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Claim, ClaimEntry, Evidence, Redaction
from app.models.system import AuditLog
from app.models.users import User
from app.services import imaging, video_evidence
from app.services.auth import ForbiddenError
from app.services.parties import party_role
from app.services.permissions import is_staff
from app.services.public_disputes import file_public
from app.services.reporter_masks import proposed as proposed_reporter_masks
from app.services.reporter_masks import to_pixels

VIEW_URL_TTL = 300
SIMILAR_MAX_DISTANCE = 6  # of 64 bits
# Claims still in moderation: the other party doesn't see them (nor their evidence).
NOT_YET_SHARED = {"submitted"}
# Claims whose unpublished evidence shows up in the moderators' "to review" list.
OPEN_CLAIM_STATUSES = ("submitted", "awaiting_response", "disputed")
PARTY_ROLES = ("claimant", "respondent")


def originals_open(claim: Claim) -> bool:
    return claim.reviewed_by is not None and claim.visibility == "public"


@dataclass(frozen=True)
class EvidenceViewer:
    """Who is looking at an evidence file, relative to its claim. One rule for the view
    link (view_url) and the `viewable` flag of every evidence list:
    the uploader always; active staff who aren't a party (audited); the claim's parties
    (reporter / reported side) once the claim is past moderation, files of visible
    entries only. Nobody else."""

    user_id: uuid.UUID | None = None
    party: bool = False  # claimant or respondent of the evidence's claim
    staff: bool = False  # active staff who is NOT a party (a party is just a party)
    claim_status: str | None = None  # status of the evidence's claim, if any
    reported: bool = False
    approved: bool = False

    @classmethod
    def for_role(
        cls, user_id: uuid.UUID | None, role: str | None, claim: Claim | None
    ) -> "EvidenceViewer":
        return cls(
            user_id,
            party=role in PARTY_ROLES,
            staff=role == "staff",
            claim_status=claim.status if claim is not None else None,
            reported=role == "respondent",
            approved=claim is not None and originals_open(claim),
        )

    def _shared(self, ev: Evidence, entry_status: str | None) -> bool:
        return (
            ev.status == "uploaded"
            and self.party
            and self.claim_status is not None
            and self.claim_status not in NOT_YET_SHARED
            and entry_status == "visible"
        )

    def can_view(self, ev: Evidence, entry_status: str | None) -> bool:
        """entry_status: status of the entry the file is attached to (None = none)."""
        if ev.status != "uploaded":
            return False
        if self.user_id is not None and ev.uploader_user_id == self.user_id:
            return True
        if self.staff:
            return True
        return self._shared(ev, entry_status) and (self.approved or not self.reported)

    def can_view_masked(self, ev: Evidence, entry_status: str | None) -> bool:
        return self.can_view(ev, entry_status) or (
            self._shared(ev, entry_status) and file_public(ev)
        )


@dataclass
class EvidenceReview:
    evidence: Evidence
    redactions: list[Redaction]
    similar: list[tuple[uuid.UUID, int]]  # other evidence with a near-identical image
    claim_id: uuid.UUID | None = None
    entry_role: str | None = None  # claimant | respondent | moderator
    # The reporter's own boxes (shares of the image, with "decision" once a moderator decided).
    reporter_masks: list[dict] = field(default_factory=list)


@dataclass
class ToReview:
    evidence: Evidence
    claim_id: uuid.UUID
    claim_status: str
    entry_role: str
    entry_type: str
    suggested_boxes: int


async def evidence_claim(
    session: AsyncSession, ev: Evidence
) -> tuple[Claim | None, ClaimEntry | None]:
    """The claim (and entry) an evidence file is attached to, if any."""
    if ev.entry_id is None:
        return None, None
    entry = await session.get(ClaimEntry, ev.entry_id)
    if entry is None:
        return None, None
    return await session.get(Claim, entry.claim_id), entry


async def ensure_no_conflict(
    session: AsyncSession, user: User, ev: Evidence
) -> tuple[Claim | None, ClaimEntry | None]:
    """Staff who are a party to the evidence's claim can't act on it as staff."""
    claim, entry = await evidence_claim(session, ev)
    if claim is not None and await party_role(session, user, claim) is not None:
        raise ForbiddenError("you're a party to this claim", code="conflict_of_interest")
    return claim, entry


def _is_image(ev: Evidence) -> bool:
    return ev.mime.startswith("image/")


class RedactionService:
    def __init__(self, session: AsyncSession, s3, s3_public, bucket: str):
        self.s = session
        self.s3 = s3
        self.s3_public = s3_public
        self.bucket = bucket

    async def _evidence(self, evidence_id: uuid.UUID, lock: bool = False) -> Evidence:
        ev = await self.s.get(Evidence, evidence_id, with_for_update=lock)
        if ev is None or ev.status != "uploaded":
            raise NotFoundError("evidence not found")
        return ev

    async def _boxes(self, evidence_id: uuid.UUID) -> list[Redaction]:
        return list(
            await self.s.scalars(
                select(Redaction)
                .where(Redaction.evidence_id == evidence_id)
                .order_by(Redaction.created_at)
            )
        )

    # ---------- moderator ----------

    async def review(self, evidence_id: uuid.UUID, moderator: User) -> EvidenceReview:
        ev = await self._evidence(evidence_id)
        claim, entry = await ensure_no_conflict(self.s, moderator, ev)
        redactions = await self._boxes(ev.id)
        similar: list[tuple[uuid.UUID, int]] = []
        if ev.phash is not None:
            rows = await self.s.execute(
                text(
                    "SELECT id, bit_count((phash # :p)::bit(64)) AS d FROM evidence "
                    "WHERE phash IS NOT NULL AND id <> :id "
                    "AND bit_count((phash # :p)::bit(64)) <= :max ORDER BY d LIMIT 20"
                ),
                {"p": ev.phash, "id": ev.id, "max": SIMILAR_MAX_DISTANCE},
            )
            similar = [(row.id, row.d) for row in rows]
        return EvidenceReview(
            ev,
            redactions,
            similar,
            claim.id if claim else None,
            entry.role if entry else None,
            list(ev.reporter_masks or []),
        )

    async def to_review(self, moderator: User, limit: int = 50) -> list[ToReview]:
        """Evidence without a published (masked) copy, oldest first: on open claims (reply
        evidence especially: nothing else brings it to a moderator) and on every public
        dispute, closed ones too (the public sees a file only as the masked copy a
        moderator confirmed: services/public_disputes.py)."""
        suggested = (
            select(func.count())
            .where(Redaction.evidence_id == Evidence.id, Redaction.status == "suggested")
            .correlate(Evidence)
            .scalar_subquery()
        )
        rows = await self.s.execute(
            select(Evidence, Claim, ClaimEntry, suggested.label("suggested"))
            .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
            .join(Claim, Claim.id == ClaimEntry.claim_id)
            .where(
                Evidence.status == "uploaded",
                Evidence.redacted_key.is_(None),
                ClaimEntry.status == "visible",
                or_(
                    Claim.status.in_(OPEN_CLAIM_STATUSES),
                    and_(
                        Claim.case_number.is_not(None),
                        Claim.visibility == "public",
                        Claim.status != "removed_by_moderation",
                    ),
                ),
            )
            .order_by(Evidence.uploaded_at, Evidence.created_at)
            .limit(limit * 2)  # room for the ones this moderator can't review
        )
        out: list[ToReview] = []
        for ev, claim, entry, n in rows:
            if await party_role(self.s, moderator, claim) is not None:
                continue  # conflict of interest: another moderator handles it
            n += len(proposed_reporter_masks(ev))  # the reporter's boxes wait for a decision too
            n += video_evidence.undecided_faces(ev)  # and so do the faces suggested on a video
            out.append(ToReview(ev, claim.id, claim.status, entry.role, entry.entry_type, n))
            if len(out) == limit:
                break
        return out

    async def add_box(
        self, moderator: User, evidence_id: uuid.UUID, kind: str, x: int, y: int, w: int, h: int
    ) -> Redaction:
        ev = await self._evidence(evidence_id, lock=True)
        await ensure_no_conflict(self.s, moderator, ev)
        if ev.width is None or ev.height is None:
            raise AppError("evidence not processed yet", code="not_processed")
        if x + w > ev.width or y + h > ev.height:
            raise ValidationFailedError("box outside the image", code="invalid_box")
        now = datetime.now(UTC)
        box = Redaction(
            evidence_id=ev.id,
            source="moderator",
            kind=kind,
            x=x,
            y=y,
            w=w,
            h=h,
            status="confirmed",
            reviewed_by=moderator.id,
            reviewed_at=now,
        )
        self.s.add(box)
        await self.s.flush()
        self._audit(moderator, "redaction.add", ev.id, {"redaction_id": str(box.id), "kind": kind})
        await self._refresh_published(moderator, ev)
        return box

    async def decide(self, moderator: User, redaction_id: uuid.UUID, status: str) -> Redaction:
        box = await self.s.get(Redaction, redaction_id, with_for_update=True)
        if box is None:
            raise NotFoundError("redaction not found")
        ev = await self._evidence(box.evidence_id, lock=True)
        await ensure_no_conflict(self.s, moderator, ev)
        box.status = status
        box.reviewed_by = moderator.id
        box.reviewed_at = datetime.now(UTC)
        await self.s.flush()
        self._audit(
            moderator, "redaction.decide", ev.id, {"redaction_id": str(box.id), "status": status}
        )
        await self._refresh_published(moderator, ev)
        return box

    async def publish(self, moderator: User, evidence_id: uuid.UUID) -> Evidence:
        """Publish one file for the other party (images: blurred copy; others: as-is)."""
        ev = await self._evidence(evidence_id, lock=True)
        await ensure_no_conflict(self.s, moderator, ev)
        if _is_image(ev):
            if ev.processing_status == "pending":
                raise AppError("still processing, try again in a few seconds", code="not_processed")
            if any(b.status == "suggested" for b in await self._boxes(ev.id)):
                raise AppError("review every suggested box first", code="unreviewed_redactions")
            if proposed_reporter_masks(ev):
                raise AppError(
                    "adopt or dismiss the reporter's masks first", code="unreviewed_redactions"
                )
        await self._publish(moderator, ev)
        return ev

    async def decide_reporter_masks(
        self, moderator: User, evidence_id: uuid.UUID, decision: str
    ) -> list[Redaction]:
        """The reporter's own boxes on this image (CLM-3): adopt = each becomes a confirmed box of
        the moderator (they can still reject one with decide()), dismiss = left out. Either way
        the proposal is decided and the file can be published. Returns the boxes created."""
        ev = await self._evidence(evidence_id, lock=True)
        await ensure_no_conflict(self.s, moderator, ev)
        waiting = proposed_reporter_masks(ev)
        if not waiting:
            raise AppError("the reporter proposed no mask to decide", code="no_reporter_masks")
        created: list[Redaction] = []
        if decision == "adopt":
            if ev.width is None or ev.height is None:
                raise AppError("evidence not processed yet", code="not_processed")
            now = datetime.now(UTC)
            for b in waiting:
                x, y, w, h = to_pixels(b, ev.width, ev.height)
                box = Redaction(
                    evidence_id=ev.id,
                    source="moderator",
                    kind="other",
                    x=x,
                    y=y,
                    w=w,
                    h=h,
                    status="confirmed",
                    reviewed_by=moderator.id,
                    reviewed_at=now,
                )
                self.s.add(box)
                created.append(box)
        stamp = {"decision": "adopted" if decision == "adopt" else "dismissed"}
        ev.reporter_masks = [
            {**b, **stamp} if b.get("decision") is None else b for b in ev.reporter_masks or []
        ]
        await self.s.flush()
        self._audit(
            moderator,
            f"redaction.reporter_masks.{decision}",
            ev.id,
            {"boxes": len(waiting)},
        )
        await self._refresh_published(moderator, ev)
        return created

    async def publish_reviewed_for_claim(self, claim_id: uuid.UUID, actor: User) -> list[uuid.UUID]:
        """Publish every file of the claim's visible entries that is ready: processed
        images with no undecided box (blurred copy), non-image files (as-is).
        Returns the ids that still need a moderator (undecided boxes, still
        processing, or processing failed). Already published files are skipped."""
        _, pending = await self.publish_claim(claim_id, actor)
        return pending

    async def publish_claim(
        self, claim_id: uuid.UUID, actor: User
    ) -> tuple[list[uuid.UUID], list[uuid.UUID]]:
        """(published now, still needing review). Flush, no commit."""
        claim = await self.s.get(Claim, claim_id)
        if claim is None:
            raise NotFoundError("claim not found")
        if await party_role(self.s, actor, claim) is not None:
            raise ForbiddenError("you're a party to this claim", code="conflict_of_interest")
        evs = list(
            await self.s.scalars(
                select(Evidence)
                .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
                .where(
                    ClaimEntry.claim_id == claim_id,
                    ClaimEntry.status == "visible",
                    Evidence.status == "uploaded",
                    Evidence.redacted_key.is_(None),
                )
                .order_by(Evidence.created_at)
                .with_for_update(of=Evidence)
            )
        )
        if not evs:
            return [], []
        undecided = set(
            await self.s.scalars(
                select(Redaction.evidence_id).where(
                    Redaction.evidence_id.in_([e.id for e in evs]),
                    Redaction.status == "suggested",
                )
            )
        )
        published, pending = [], []
        for ev in evs:
            if _is_image(ev) and (
                ev.processing_status != "done" or ev.id in undecided or proposed_reporter_masks(ev)
            ):
                pending.append(ev.id)
                continue
            await self._publish(actor, ev, auto=True)
            published.append(ev.id)
        return published, pending

    async def _publish(self, actor: User, ev: Evidence, auto: bool = False) -> None:
        if _is_image(ev):
            boxes = await self._boxes(ev.id)
            confirmed = [imaging.Box(b.x, b.y, b.w, b.h) for b in boxes if b.status == "confirmed"]
            original = await asyncio.to_thread(self._get, ev.storage_key)
            try:
                img = await asyncio.to_thread(imaging.open_image, original)
                rendered = await asyncio.to_thread(imaging.render_redacted, img, confirmed)
            except Exception as exc:
                raise AppError("this image can't be opened", code="not_publishable") from exc
            key = f"redacted/{ev.id}.jpg"
            await asyncio.to_thread(
                self.s3.put_object,
                Bucket=self.bucket,
                Key=key,
                Body=rendered,
                ContentType="image/jpeg",
            )
            detail: dict = {"boxes": len(confirmed)}
        else:  # PDF / video: shown as-is once a moderator looked at it
            key = f"redacted/{ev.id}"
            await asyncio.to_thread(
                self.s3.copy_object,
                Bucket=self.bucket,
                Key=key,
                CopySource={"Bucket": self.bucket, "Key": ev.storage_key},
                ContentType=ev.mime,
                MetadataDirective="REPLACE",
            )
            detail = {"as_is": True}
        if auto:
            detail["auto"] = True
        ev.redacted_key = key
        ev.redaction_published_at = datetime.now(UTC)
        ev.redaction_published_by = actor.id
        self._audit(actor, "evidence.publish_redacted", ev.id, detail)
        await self.s.flush()

    async def _refresh_published(self, moderator: User, ev: Evidence) -> None:
        """A box changed on a published image: re-render the published copy now, or
        take it down if some box is undecided again (never leave a stale copy)."""
        if ev.redacted_key is None or not _is_image(ev):
            await self.s.flush()
            return
        if any(b.status == "suggested" for b in await self._boxes(ev.id)):
            ev.redacted_key = None
            ev.redaction_published_at = ev.redaction_published_by = None
            self._audit(moderator, "evidence.unpublish_redacted", ev.id, None)
            await self.s.flush()
            return
        await self._publish(moderator, ev)

    # ---------- viewing ----------

    async def view_url(self, user: User, evidence_id: uuid.UUID, variant: str | None) -> str:
        """The original for the reporter, the reported party (once the claim is approved)
        and staff; variant="redacted" gives the optional blurred copy. Nobody else."""
        ev = await self._evidence(evidence_id)
        claim, entry = await evidence_claim(self.s, ev)
        role = await party_role(self.s, user, claim) if claim is not None else None
        if role is None and is_staff(user) and user.status == "active":
            role = "staff"
        viewer = EvidenceViewer.for_role(user.id, role, claim)
        entry_status = entry.status if entry is not None else None
        if variant == "redacted":
            if not viewer.can_view_masked(ev, entry_status):
                raise NotFoundError("evidence not found")
            if ev.redacted_key is None:
                raise AppError("no blurred version", code="not_published")
            return await self.presign(ev.redacted_key)
        if not viewer.can_view(ev, entry_status):
            raise NotFoundError("evidence not found")
        if viewer.staff and ev.uploader_user_id != user.id:
            self._audit(user, "evidence.view_original", ev.id, None)
            await self.s.flush()
        return await self.presign(ev.storage_key)

    async def presign(self, key: str) -> str:
        return await asyncio.to_thread(
            self.s3_public.generate_presigned_url,
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=VIEW_URL_TTL,
        )

    def _get(self, key: str) -> bytes:
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def _audit(self, actor: User, action: str, evidence_id: uuid.UUID, detail: dict | None):
        self.s.add(
            AuditLog(
                actor_id=actor.id,
                action=action,
                target_type="evidence",
                target_id=str(evidence_id),
                detail=detail,
            )
        )
