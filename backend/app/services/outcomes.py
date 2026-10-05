"""How claims end. Outcomes are facts about what happened, never verdicts.

- Resolved outcomes (refunded, replaced, misunderstanding...): one side proposes,
  the other side must accept. One side alone can never close a claim (sides, not
  users: two representatives of one company are the same side).
- Contested outcomes ("Answered...") only once the respondent has answered (disputed);
  dismissals at any stage. Set by a moderator with a written reason (appeals in step 9).
- Unanswered: set by the system when the response window passes (worker). Not final:
  a late response reopens it (threads), and a moderator can still record an outcome.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Claim, ClaimOutcome, ClaimResolution
from app.models.system import OutboxJob
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.credibility import reverse_outcome
from app.services.dispute_notices import notify_followers
from app.services.inbox import notify_user
from app.services.parties import party_role, party_user_ids
from app.services.permissions import is_staff

# Only claims a moderator has let through can be closed by the parties.
OPEN_STATUSES = ("awaiting_response", "disputed")
MODERATOR_STATUS = {"contested": "closed_by_moderation", "dismissed": "removed_by_moderation"}


class ClaimNotOpenError(AppError):
    status_code = 409
    code = "claim_not_open"


async def notify_parties(
    s: AsyncSession, claim: Claim, kind: str, payload: dict, sides=("claimant", "respondent")
) -> None:
    """In-app notice to the given sides (the respondent only for public claims)."""
    parties = await party_user_ids(s, claim)
    for side in sides:
        if side == "respondent" and claim.visibility != "public":
            continue
        for user_id in parties[side]:
            await notify_user(s, user_id, kind, payload)


class OutcomeService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def _claim_for_party(self, user: User, claim_id: uuid.UUID) -> tuple[Claim, str]:
        claim = await self.s.get(Claim, claim_id, with_for_update=True)
        role = await party_role(self.s, user, claim) if claim else None
        if claim is None or role is None:
            raise NotFoundError("claim not found")
        return claim, role

    async def _outcome(self, code: str, claim: Claim, set_by: str) -> ClaimOutcome:
        outcome = await self.s.get(ClaimOutcome, code)
        if outcome is None or not outcome.active or outcome.set_by != set_by:
            raise ValidationFailedError(f"outcome not allowed here: {code}", code="invalid_outcome")
        if outcome.applies_to not in ("either", claim.direction):
            raise ValidationFailedError(
                "this outcome doesn't apply to this kind of claim", code="invalid_outcome"
            )
        return outcome

    async def _open_resolution(self, claim_id: uuid.UUID) -> ClaimResolution | None:
        return await self.s.scalar(
            select(ClaimResolution)
            .where(
                ClaimResolution.claim_id == claim_id,
                ClaimResolution.accepted_at.is_(None),
                ClaimResolution.cancelled_at.is_(None),
            )
            .with_for_update()
        )

    # ---------- mutual resolution ----------

    async def propose(
        self, user: User, claim_id: uuid.UUID, outcome_code: str, note: str | None
    ) -> ClaimResolution:
        claim, role = await self._claim_for_party(user, claim_id)
        if claim.status not in OPEN_STATUSES:
            raise ClaimNotOpenError("this claim can't be resolved right now")
        await self._outcome(outcome_code, claim, "both_parties")

        existing = await self._open_resolution(claim.id)
        if existing:
            if existing.proposed_role != role:
                raise AppError("answer the other party's proposal first", code="resolution_pending")
            existing.cancelled_at = datetime.now(UTC)  # replacing my side's proposal
            await self.s.flush()

        resolution = ClaimResolution(
            claim_id=claim.id,
            outcome_code=outcome_code,
            proposed_by=user.id,
            proposed_role=role,
            note=note,
        )
        self.s.add(resolution)
        await self.s.flush()
        other = "respondent" if role == "claimant" else "claimant"
        await notify_parties(
            self.s,
            claim,
            "claim.proposal",
            {"claim_id": str(claim.id), "resolution_id": str(resolution.id)},
            sides=(other,),
        )
        return resolution

    async def _open_proposal_for_party(
        self, user: User, claim_id: uuid.UUID, resolution_id: uuid.UUID
    ) -> tuple[Claim, ClaimResolution, str]:
        claim, role = await self._claim_for_party(user, claim_id)
        resolution = await self._open_resolution(claim.id)
        if resolution is None or resolution.id != resolution_id:
            raise NotFoundError("no open proposal")
        return claim, resolution, role

    async def accept(self, user: User, claim_id: uuid.UUID, resolution_id: uuid.UUID) -> Claim:
        claim, resolution, role = await self._open_proposal_for_party(user, claim_id, resolution_id)
        if resolution.proposed_role == role:  # sides, not users (several representatives)
            raise ForbiddenError("the other party must accept", code="own_proposal")
        if claim.status not in OPEN_STATUSES:
            raise ClaimNotOpenError("this claim can't be resolved right now")
        now = datetime.now(UTC)
        resolution.accepted_by = user.id
        resolution.accepted_at = now
        claim.status = "resolved_by_agreement"
        claim.outcome_code = resolution.outcome_code
        claim.outcome_set_at = now
        claim.resolved_at = now
        self.s.add(OutboxJob(job_type="claim.closed", payload={"claim_id": str(claim.id)}))
        await notify_parties(self.s, claim, "claim.outcome", _outcome_payload(claim))
        await notify_followers(self.s, claim, "outcome")
        await self.s.flush()
        return claim

    async def decline(self, user: User, claim_id: uuid.UUID, resolution_id: uuid.UUID) -> None:
        """Either party can withdraw or refuse an open proposal."""
        _, resolution, _ = await self._open_proposal_for_party(user, claim_id, resolution_id)
        resolution.cancelled_at = datetime.now(UTC)
        await self.s.flush()

    # ---------- moderator ----------

    async def set_by_moderator(
        self, moderator: User, claim_id: uuid.UUID, outcome_code: str, reason: str
    ) -> Claim:
        if not is_staff(moderator):
            raise ForbiddenError("not allowed")
        claim = await self.s.get(Claim, claim_id, with_for_update=True)
        if claim is None:
            raise NotFoundError("claim not found")
        # A system "Not answered" can still be corrected (e.g. manipulated evidence found).
        system_unanswered = claim.status == "unanswered" and claim.outcome_set_by is None
        if claim.outcome_code is not None and not system_unanswered:
            raise ClaimNotOpenError("outcome already recorded (changes go through appeals)")
        if await party_role(self.s, moderator, claim):
            raise ForbiddenError(
                "moderators can't decide their own claims", code="conflict_of_interest"
            )
        outcome = await self._outcome(outcome_code, claim, "moderator")
        if outcome.category == "contested" and claim.status != "disputed":
            raise ClaimNotOpenError(
                "this outcome needs an answer from the other party", code="not_answered"
            )
        if system_unanswered and claim.outcome_code:
            await reverse_outcome(self.s, claim, claim.outcome_code)
        now = datetime.now(UTC)
        claim.status = MODERATOR_STATUS[outcome.category]
        claim.outcome_code = outcome.code
        claim.outcome_reason = reason.strip()
        claim.outcome_set_by = moderator.id
        claim.outcome_set_at = now
        claim.resolved_at = now
        claim.assigned_to = claim.assigned_at = None
        if claim.reviewed_by is None:
            claim.reviewed_by, claim.reviewed_at = moderator.id, now
        open_resolution = await self._open_resolution(claim.id)
        if open_resolution:
            open_resolution.cancelled_at = now
        audit(
            self.s,
            moderator.id,
            "claim.outcome",
            "claim",
            claim.id,
            {"outcome": outcome.code, "reason": claim.outcome_reason},
        )
        self.s.add(OutboxJob(job_type="claim.closed", payload={"claim_id": str(claim.id)}))
        await notify_parties(self.s, claim, "claim.outcome", _outcome_payload(claim))
        await notify_followers(self.s, claim, "outcome")
        await self.s.flush()
        return claim


def _outcome_payload(claim: Claim) -> dict:
    return {"claim_id": str(claim.id), "outcome": claim.outcome_code}
