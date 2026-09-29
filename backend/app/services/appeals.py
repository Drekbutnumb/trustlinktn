"""Appeals: one per person per decision, decided by a different moderator.

What can be appealed:
- a moderator outcome on a claim (by either party), within the appeal window
- a rejected store ownership verification (by the store owner)
- a sanction on your account (while it's active)
An appeal is tied to the decision it contests (decision_at): a re-decided claim can be
appealed again, and an appeal whose decision has since changed can't overturn the new one.
Overturning:
- claim outcome: the outcome is cleared, the claim goes back to where it was,
  and its credibility effect is reversed (refused if the claimant has refiled meanwhile)
- ownership rejection: ownership is granted
- sanction: lifted
The appellant gets an in-app notification with the decision.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError
from app.models.claims import Claim, ClaimEntry
from app.models.credibility import Appeal
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge
from app.models.system import OutboxJob
from app.models.users import User, UserSanction
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ClaimsService, ConflictError
from app.services.credibility import reverse_outcome
from app.services.inbox import notify_user
from app.services.outcomes import notify_parties
from app.services.ownership import OwnershipService
from app.services.parties import party_role
from app.services.permissions import is_staff
from app.services.sanctions import MODERATOR_KINDS, SanctionService
from app.services.settings import get_setting


@dataclass
class StaffAppeal:
    """An open appeal with what the deciding moderator needs to see."""

    appeal: Appeal
    context: dict[str, Any]
    decision_current: bool  # False: the decision changed since; can only be upheld


class AppealService:
    def __init__(self, session: AsyncSession, redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto

    # ---------- filing ----------

    async def file(self, user: User, target_type: str, target_id: uuid.UUID, text: str) -> Appeal:
        decider, decision_at = await self._check_appealable(user, target_type, target_id)
        exists = await self.s.scalar(
            select(Appeal.id).where(
                Appeal.target_type == target_type,
                Appeal.target_id == target_id,
                Appeal.appellant_id == user.id,
                Appeal.decision_at.is_not_distinct_from(decision_at),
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
            decision_at=decision_at,
        )
        self.s.add(appeal)
        await self.s.flush()
        await self.s.refresh(appeal)
        return appeal

    async def _check_appealable(
        self, user: User, target_type: str, target_id: uuid.UUID
    ) -> tuple[uuid.UUID | None, datetime | None]:
        """(who decided, when): the appeal is tied to that decision."""
        window = timedelta(days=int(await get_setting(self.s, "appeal_window_days")))
        now = datetime.now(UTC)
        if target_type == "claim_outcome":
            claim = await self.s.get(Claim, target_id)
            role = await party_role(self.s, user, claim) if claim else None
            if claim is None or not role:
                raise NotFoundError("claim not found")
            if claim.outcome_set_by is None:
                if claim.outcome_code == "unanswered" and role == "respondent":
                    # Nothing to appeal: a late reply with evidence reopens the claim.
                    raise AppError(
                        "no one decided this: answer the claim with evidence to reopen it",
                        code="not_appealable",
                    )
                raise AppError("only moderator decisions can be appealed", code="not_appealable")
            if claim.outcome_set_at < now - window:
                raise AppError("the appeal window has passed", code="appeal_window_passed")
            return claim.outcome_set_by, claim.outcome_set_at
        if target_type == "ownership_rejection":
            challenge = await self.s.get(OwnershipChallenge, target_id)
            if challenge is None or challenge.user_id != user.id:
                raise NotFoundError("verification not found")
            if challenge.status != "rejected":
                raise AppError("only rejections can be appealed", code="not_appealable")
            if challenge.decided_at < now - window:
                raise AppError("the appeal window has passed", code="appeal_window_passed")
            return challenge.decided_by, challenge.decided_at
        sanction = await self.s.get(UserSanction, target_id)
        if sanction is None or sanction.user_id != user.id:
            raise NotFoundError("sanction not found")
        if sanction.lifted_at is not None:
            raise AppError("this sanction is no longer active", code="not_appealable")
        return sanction.created_by, sanction.starts_at

    # ---------- deciding ----------

    async def queue(self, mod: User) -> list[StaffAppeal]:
        """Open appeals this moderator may decide, oldest first, with their context."""
        if not is_staff(mod):
            raise ForbiddenError("not allowed")
        rows = list(
            await self.s.scalars(
                select(Appeal).where(Appeal.status == "open").order_by(Appeal.created_at)
            )
        )
        items = []
        for a in rows:
            if mod.id in (a.original_decider_id, a.appellant_id):
                continue
            context, current = await self._context(a)
            if a.target_type == "claim_outcome" and await party_role(
                self.s, mod, await self.s.get_one(Claim, a.target_id)
            ):
                continue
            if await self._admin_only(a) and mod.role_code != "admin":
                continue
            items.append(StaffAppeal(a, context, current))
        return items

    async def _admin_only(self, appeal: Appeal) -> bool:
        """Appeals of sanctions only an admin can lift (account suspension, staff)."""
        if appeal.target_type != "sanction":
            return False
        sanction = await self.s.get_one(UserSanction, appeal.target_id)
        target = await self.s.get_one(User, sanction.user_id)
        return sanction.kind not in MODERATOR_KINDS or is_staff(target)

    async def _context(self, appeal: Appeal) -> tuple[dict[str, Any], bool]:
        """What was decided (facts only) and whether that decision still stands."""
        if appeal.target_type == "claim_outcome":
            claim = await self.s.get_one(Claim, appeal.target_id)
            current = claim.outcome_code is not None and (
                appeal.decision_at is None or claim.outcome_set_at == appeal.decision_at
            )
            return {
                "claim_id": str(claim.id),
                "title": claim.title,
                "direction": claim.direction,
                "status": claim.status,
                "outcome_code": claim.outcome_code,
                "outcome_reason": claim.outcome_reason,
                "outcome_set_at": claim.outcome_set_at,
                "appellant_role": "claimant"
                if claim.claimant_user_id == appeal.appellant_id
                else "respondent",
            }, current
        if appeal.target_type == "ownership_rejection":
            challenge = await self.s.get_one(OwnershipChallenge, appeal.target_id)
            profile = await self.s.get_one(Profile, challenge.profile_id)
            return {
                "challenge_id": str(challenge.id),
                "platform": profile.platform_code,
                "handle": profile.current_handle,
                "url": profile.url,
                "method": challenge.method,
                "evidence_id": str(challenge.evidence_id) if challenge.evidence_id else None,
                "status": challenge.status,
                "decision_reason": challenge.decision_reason,
                "decided_at": challenge.decided_at,
            }, challenge.status == "rejected"
        sanction = await self.s.get_one(UserSanction, appeal.target_id)
        return {
            "sanction_id": str(sanction.id),
            "user_id": str(sanction.user_id),
            "kind": sanction.kind,
            "source": sanction.source,
            "reason": sanction.reason,
            "starts_at": sanction.starts_at,
            "ends_at": sanction.ends_at,
            "lifted_at": sanction.lifted_at,
        }, sanction.lifted_at is None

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
        if mod.role_code != "admin" and await self._admin_only(appeal):
            raise ForbiddenError("only an admin can decide this appeal", code="admin_only")
        if overturn:
            _, current = await self._context(appeal)
            if not current:
                raise ConflictError(
                    "the appealed decision has changed since; uphold to close this appeal",
                    code="appeal_moot",
                )
            await self._overturn(mod, appeal, reason.strip())
        appeal.status = "overturned" if overturn else "upheld"
        appeal.decided_by, appeal.decided_at = mod.id, datetime.now(UTC)
        appeal.decision_reason = reason.strip()
        await notify_user(
            self.s,
            appeal.appellant_id,
            "appeal.decided",
            {
                "appeal_id": str(appeal.id),
                "target_type": appeal.target_type,
                "target_id": str(appeal.target_id),
                "status": appeal.status,
            },
        )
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

    async def _overturn(self, mod: User, appeal: Appeal, reason: str) -> None:
        if appeal.target_type == "claim_outcome":
            await self._reopen_claim(appeal.target_id, mod, f"appeal {appeal.id}: {reason}")
        elif appeal.target_type == "ownership_rejection":
            challenge = await self.s.get_one(OwnershipChallenge, appeal.target_id)
            await OwnershipService(self.s, self.crypto)._grant(challenge, decided_by=mod.id)
        else:
            await SanctionService(self.s, self.redis).lift(
                mod, appeal.target_id, f"appeal {appeal.id} overturned"
            )

    async def _reopen_claim(self, claim_id: uuid.UUID, mod: User, reason: str) -> None:
        claim = await self.s.get_one(Claim, claim_id, with_for_update=True)
        if await self._newer_active_claim(claim):
            raise ConflictError(
                "the reporter has a newer open claim against this target: uphold this appeal "
                "and handle it in the newer claim",
                code="newer_claim_open",
            )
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
            await reverse_outcome(self.s, claim, old, actor=mod, reason=reason)
        self.s.add(OutboxJob(job_type="claim.reopened", payload={"claim_id": str(claim.id)}))
        await notify_parties(self.s, claim, "claim.reopened", {"claim_id": str(claim.id)})
        await self.s.flush()

    async def _newer_active_claim(self, claim: Claim) -> bool:
        return await ClaimsService(self.s, self.redis, self.crypto).newer_active_claim(claim)

    async def mine(self, user: User) -> list[Appeal]:
        return list(
            await self.s.scalars(
                select(Appeal)
                .where(Appeal.appellant_id == user.id)
                .order_by(Appeal.created_at.desc())
            )
        )
