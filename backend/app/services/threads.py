import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError
from app.models.claims import Claim, ClaimEntry
from app.models.system import OutboxJob
from app.models.users import User
from app.services.claims import ClaimsService, ConflictError
from app.services.credibility import reverse_outcome
from app.services.dispute_notices import notify_followers
from app.services.inbox import notify_user
from app.services.parties import party_role, party_user_ids
from app.services.public_disputes import on_entry_added
from app.services.turns import new_entry_round, refusal


async def notify_other_side(
    s: AsyncSession, claim: Claim, author_role: str, kind: str, payload: dict
) -> None:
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

        entries = list(
            await self.s.scalars(select(ClaimEntry).where(ClaimEntry.claim_id == claim.id))
        )
        thread, turn = await self.claims.turns_for(claim, role, entries)
        if await self.claims.late_reply_blocked(claim, role, thread.entry_counts):
            raise ConflictError(
                "this claim was closed as not answered and the reporter has since filed "
                "a newer claim about the same account: reply in that one",
                code="newer_claim_open",
            )
        if entry_type not in turn.allowed:
            raise refusal(claim, role, entry_type, turn, thread)

        evidence = await self.claims.usable_evidence(user.id, evidence_ids)
        entry = ClaimEntry(
            claim_id=claim.id,
            author_user_id=user.id,
            role=role,
            entry_type=entry_type,
            round=new_entry_round(claim, thread, role, entry_type),
            text=text.strip(),
        )
        self.s.add(entry)
        await self.s.flush()
        for ev in evidence:
            ev.entry_id = entry.id
        if role == "claimant" and evidence:
            from app.services.identity.evidence_links import propose_for_claim

            await propose_for_claim(self.s, self.claims.identity.crypto, claim, evidence)
        payload = {"claim_id": str(claim.id), "entry_id": str(entry.id)}
        self.s.add(OutboxJob(job_type="claim.entry_added", payload=payload))
        if role == "respondent" and claim.status == "unanswered":
            await self._reopen_late_reply(claim)
        else:
            if role == "respondent" and claim.status == "awaiting_response":
                claim.status = "disputed"
            elif role == "claimant" and claim.status == "submitted":
                claim.more_evidence_requested_at = None
                claim.assigned_to = claim.assigned_at = None
            await notify_other_side(self.s, claim, role, "claim.response", payload)
        await on_entry_added(self.s, claim, entry)
        await notify_followers(self.s, claim, entry.entry_type)
        await self.s.flush()
        await self.s.refresh(entry)
        return entry

    async def _reopen_late_reply(self, claim: Claim) -> None:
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
