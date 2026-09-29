"""Right of reply: controlled thread entries after the opening claim.

- Only the two parties post (moderator notes come with the moderation dashboard).
- Only once moderation has let the claim through (awaiting_response / disputed).
- Respondent: first entry is a "response" (claim becomes "disputed"), then "rebuttal".
  A late response on a claim the system closed as "Not answered" reopens it as
  "disputed" (right of reply: the respondent may have learned about it late), unless
  the claimant has filed a newer claim on the same target since (reply there instead).
- Claimant: "rebuttal" only after the respondent has answered; "correction" anytime,
  and on a claim still in review when a moderator asked for more evidence (the claim
  goes back to the moderation queue).
- Each side has a capped number of rounds (setting thread_max_rounds_per_side).
- Every entry needs its own evidence (also enforced by the DB); entries are immutable.
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Claim, ClaimEntry
from app.models.system import OutboxJob
from app.models.users import User
from app.services.claims import ClaimsService, ConflictError, entry_types_allowed
from app.services.credibility import reverse_outcome
from app.services.inbox import notify_user
from app.services.outcomes import ClaimNotOpenError
from app.services.parties import party_role, party_user_ids
from app.services.settings import get_setting


async def notify_other_side(
    s: AsyncSession, claim: Claim, author_role: str, kind: str, payload: dict
) -> None:
    """In-app notice to the other party. The respondent only hears about public claims."""
    other = "respondent" if author_role == "claimant" else "claimant"
    if other == "respondent" and claim.visibility != "public":
        return
    for user_id in (await party_user_ids(s, claim))[other]:
        await notify_user(s, user_id, kind, payload)


class ThreadService:
    def __init__(self, session: AsyncSession, redis, crypto: IdentifierCrypto):
        self.s = session
        self.claims = ClaimsService(session, redis, crypto)

    async def add_entry(
        self,
        user: User,
        claim_id: uuid.UUID,
        entry_type: str,
        text: str,
        evidence_ids: list[uuid.UUID],
    ) -> ClaimEntry:
        claim = await self.s.get(Claim, claim_id, with_for_update=True)
        role = await party_role(self.s, user, claim) if claim else None
        if claim is None or role is None:
            raise NotFoundError("claim not found")

        counts = dict(
            (
                await self.s.execute(
                    select(ClaimEntry.role, func.count())
                    .where(ClaimEntry.claim_id == claim.id, ClaimEntry.entry_type != "opening")
                    .group_by(ClaimEntry.role)
                )
            ).all()
        )
        mine = counts.get(role, 0)
        max_rounds = int(await get_setting(self.s, "thread_max_rounds_per_side"))
        if await self.claims.late_reply_blocked(claim, role, counts):
            # Reopening would give the claimant two open claims on the same target.
            raise ConflictError(
                "this claim was closed as not answered and the reporter has since filed "
                "a newer claim about the same account: reply in that one",
                code="newer_claim_open",
            )
        if entry_type not in entry_types_allowed(claim, role, counts, max_rounds):
            if not entry_types_allowed(claim, role, counts, None):
                raise ClaimNotOpenError("this claim is not open for replies")
            if mine >= max_rounds:
                raise AppError(
                    f"you've used all {max_rounds} replies on this claim",
                    code="rounds_exhausted",
                )
            self._check_type(role, entry_type, mine, counts.get("respondent", 0) > 0)
            raise ValidationFailedError(
                "this kind of entry isn't possible now", code="invalid_entry_type"
            )

        evidence = await self.claims.usable_evidence(user.id, evidence_ids)
        entry = ClaimEntry(
            claim_id=claim.id,
            author_user_id=user.id,
            role=role,
            entry_type=entry_type,
            round=mine + 1,
            text=text.strip(),
        )
        self.s.add(entry)
        await self.s.flush()
        for ev in evidence:
            ev.entry_id = entry.id
        payload = {"claim_id": str(claim.id), "entry_id": str(entry.id)}
        self.s.add(OutboxJob(job_type="claim.entry_added", payload=payload))
        if role == "respondent" and claim.status == "unanswered":
            await self._reopen_late_reply(claim)  # notifies the claimant (claim.reopened)
        else:
            if role == "respondent" and claim.status == "awaiting_response":
                claim.status = "disputed"
            elif role == "claimant" and claim.status == "submitted":
                # Answer to "more evidence please": back to the moderation queue.
                claim.more_evidence_requested_at = None
                claim.assigned_to = claim.assigned_at = None
            await notify_other_side(self.s, claim, role, "claim.response", payload)
        await self.s.flush()
        await self.s.refresh(entry)
        return entry

    async def _reopen_late_reply(self, claim: Claim) -> None:
        """The system closed it as "Not answered"; the respondent answers now."""
        old = claim.outcome_code
        claim.status = "disputed"
        claim.outcome_code = claim.outcome_reason = None
        claim.outcome_set_by = claim.outcome_set_at = claim.resolved_at = None
        if old:
            await reverse_outcome(self.s, claim, old)
        self.s.add(OutboxJob(job_type="claim.reopened", payload={"claim_id": str(claim.id)}))
        await notify_user(
            self.s, claim.claimant_user_id, "claim.reopened", {"claim_id": str(claim.id)}
        )

    @staticmethod
    def _check_type(role: str, entry_type: str, mine: int, respondent_answered: bool) -> None:
        if role == "respondent":
            expected = "response" if mine == 0 else "rebuttal"
            if entry_type != expected:
                raise ValidationFailedError(
                    f"your next entry must be a {expected}", code="invalid_entry_type"
                )
            return
        if entry_type == "correction":
            return
        if entry_type == "rebuttal" and respondent_answered:
            return
        raise ValidationFailedError(
            "you can add a correction now; a rebuttal once the other side has answered",
            code="invalid_entry_type",
        )
