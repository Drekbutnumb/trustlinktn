"""Appeals: one per person per decision, decided by a different moderator.

What can be appealed:
- a moderator outcome on a claim (by either party), within the appeal window
- a rejected store ownership verification (by the store owner)
- a sanction on your account (while it's active)
Overturning:
- claim outcome: the outcome is cleared, the claim goes back to where it was,
  and its credibility effect is reversed
- ownership rejection: ownership is granted
- sanction: lifted
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError
from app.models.claims import Claim, ClaimEntry
from app.models.credibility import Appeal
from app.models.ownership import OwnershipChallenge
from app.models.system import OutboxJob
from app.models.users import User, UserSanction
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.credibility import reverse_outcome
from app.services.ownership import OwnershipService
from app.services.parties import party_role
from app.services.permissions import is_staff
from app.services.sanctions import SanctionService
from app.services.settings import get_setting


class AppealService:
    def __init__(self, session: AsyncSession, redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto

    # ---------- filing ----------

    async def file(self, user: User, target_type: str, target_id: uuid.UUID, text: str) -> Appeal:
        decider = await self._check_appealable(user, target_type, target_id)
        exists = await self.s.scalar(
            select(Appeal.id).where(
                Appeal.target_type == target_type,
                Appeal.target_id == target_id,
                Appeal.appellant_id == user.id,
            )
        )
        if exists:
            raise ConflictError("you already appealed this decision", code="already_appealed")
        appeal = Appeal(
            target_type=target_type,
            target_id=target_id,
            appellant_id=user.id,
            text=text.strip(),
            original_decider_id=decider,
        )
        self.s.add(appeal)
        await self.s.flush()
        await self.s.refresh(appeal)
        return appeal

    async def _check_appealable(
        self, user: User, target_type: str, target_id: uuid.UUID
    ) -> uuid.UUID | None:
        window = timedelta(days=int(await get_setting(self.s, "appeal_window_days")))
        now = datetime.now(UTC)
        if target_type == "claim_outcome":
            claim = await self.s.get(Claim, target_id)
            if claim is None or not await party_role(self.s, user, claim):
                raise NotFoundError("claim not found")
            if claim.outcome_set_by is None:
                raise AppError("only moderator decisions can be appealed", code="not_appealable")
            if claim.outcome_set_at < now - window:
                raise AppError("the appeal window has passed", code="appeal_window_passed")
            return claim.outcome_set_by
        if target_type == "ownership_rejection":
            challenge = await self.s.get(OwnershipChallenge, target_id)
            if challenge is None or challenge.user_id != user.id:
                raise NotFoundError("verification not found")
            if challenge.status != "rejected":
                raise AppError("only rejections can be appealed", code="not_appealable")
            if challenge.decided_at < now - window:
                raise AppError("the appeal window has passed", code="appeal_window_passed")
            return challenge.decided_by
        sanction = await self.s.get(UserSanction, target_id)
        if sanction is None or sanction.user_id != user.id:
            raise NotFoundError("sanction not found")
        if sanction.lifted_at is not None:
            raise AppError("this sanction is no longer active", code="not_appealable")
        return sanction.created_by

    # ---------- deciding ----------

    async def queue(self, mod: User) -> list[Appeal]:
        if not is_staff(mod):
            raise ForbiddenError("not allowed")
        rows = await self.s.scalars(
            select(Appeal).where(Appeal.status == "open").order_by(Appeal.created_at)
        )
        return [a for a in rows if a.original_decider_id != mod.id and a.appellant_id != mod.id]

    async def decide(self, mod: User, appeal_id: uuid.UUID, overturn: bool, reason: str) -> Appeal:
        if not is_staff(mod):
            raise ForbiddenError("not allowed")
        appeal = await self.s.get(Appeal, appeal_id, with_for_update=True)
        if appeal is None:
            raise NotFoundError("appeal not found")
        if appeal.status != "open":
            raise AppError("already decided", code="appeal_closed")
        if mod.id in (appeal.original_decider_id, appeal.appellant_id):
            raise ForbiddenError(
                "a different moderator must decide this appeal", code="conflict_of_interest"
            )
        if appeal.target_type == "claim_outcome":
            claim = await self.s.get_one(Claim, appeal.target_id)
            if await party_role(self.s, mod, claim):
                raise ForbiddenError("you're a party to this claim", code="conflict_of_interest")
        if overturn:
            await self._overturn(mod, appeal)
        appeal.status = "overturned" if overturn else "upheld"
        appeal.decided_by, appeal.decided_at = mod.id, datetime.now(UTC)
        appeal.decision_reason = reason.strip()
        audit(
            self.s,
            mod.id,
            f"appeal.{appeal.status}",
            appeal.target_type,
            appeal.target_id,
            {"appeal_id": str(appeal.id), "reason": reason},
        )
        await self.s.flush()
        return appeal

    async def _overturn(self, mod: User, appeal: Appeal) -> None:
        if appeal.target_type == "claim_outcome":
            await self._reopen_claim(appeal.target_id)
        elif appeal.target_type == "ownership_rejection":
            challenge = await self.s.get_one(OwnershipChallenge, appeal.target_id)
            await OwnershipService(self.s, self.crypto)._grant(challenge, decided_by=mod.id)
        else:
            await SanctionService(self.s, self.redis).lift(
                mod, appeal.target_id, f"appeal {appeal.id} overturned"
            )

    async def _reopen_claim(self, claim_id: uuid.UUID) -> None:
        claim = await self.s.get_one(Claim, claim_id, with_for_update=True)
        old = claim.outcome_code
        answered = await self.s.scalar(
            select(ClaimEntry.id)
            .where(ClaimEntry.claim_id == claim.id, ClaimEntry.role == "respondent")
            .limit(1)
        )
        if claim.visibility != "public":
            claim.status = "submitted"  # dismissed at intake: back to the review queue
        else:
            claim.status = "disputed" if answered else "awaiting_response"
            days = int(await get_setting(self.s, "default_response_window_days"))
            claim.response_deadline = datetime.now(UTC) + timedelta(days=days)
        claim.outcome_code = claim.outcome_reason = None
        claim.outcome_set_by = claim.outcome_set_at = claim.resolved_at = None
        if old:
            await reverse_outcome(self.s, claim, old)
        self.s.add(OutboxJob(job_type="claim.reopened", payload={"claim_id": str(claim.id)}))
        await self.s.flush()

    async def mine(self, user: User) -> list[Appeal]:
        return list(
            await self.s.scalars(
                select(Appeal)
                .where(Appeal.appellant_id == user.id)
                .order_by(Appeal.created_at.desc())
            )
        )
