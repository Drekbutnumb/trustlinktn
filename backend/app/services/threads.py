"""Right of reply: controlled thread entries after the opening claim.

- Only the two parties post (moderator notes come with the moderation dashboard).
- Only once moderation has let the claim through (awaiting_response / disputed).
- Respondent: first entry is a "response" (claim becomes "disputed"), then "rebuttal".
- Claimant: "rebuttal" only after the respondent has answered; "correction" anytime.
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
from app.services.claims import ClaimsService
from app.services.outcomes import OPEN_STATUSES, ClaimNotOpenError
from app.services.parties import party_role
from app.services.settings import get_setting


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
        if claim.status not in OPEN_STATUSES:
            raise ClaimNotOpenError("this claim is not open for replies")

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
        respondent_answered = counts.get("respondent", 0) > 0
        self._check_type(role, entry_type, mine, respondent_answered)

        max_rounds = int(await get_setting(self.s, "thread_max_rounds_per_side"))
        if mine >= max_rounds:
            raise AppError(
                f"you've used all {max_rounds} replies on this claim", code="rounds_exhausted"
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
        if role == "respondent" and claim.status == "awaiting_response":
            claim.status = "disputed"
        self.s.add(
            OutboxJob(
                job_type="claim.entry_added",
                payload={"claim_id": str(claim.id), "entry_id": str(entry.id)},
            )
        )
        await self.s.flush()
        await self.s.refresh(entry)
        return entry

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
