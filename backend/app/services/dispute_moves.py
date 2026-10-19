import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimResolution
from app.models.users import User
from app.services import turns
from app.services.claims import claim_turns
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import candidate_target_ids, party_roles


@dataclass(frozen=True)
class DisputeMove:
    claim: Claim
    role: str
    kind: str
    thread: turns.ThreadTurns
    turn: turns.TurnInfo
    proposal_at: datetime | None


async def my_claims(session: AsyncSession, user: User) -> list[tuple[Claim, str]]:
    filed = await session.scalars(select(Claim).where(Claim.claimant_user_id == user.id))
    mine: dict[uuid.UUID, tuple[Claim, str]] = {c.id: (c, "claimant") for c in filed}
    candidates = [
        c
        for c in await session.scalars(select(Claim).where(candidate_target_ids(user)))
        if c.id not in mine
    ]
    roles = await party_roles(session, user, candidates)
    for c in candidates:
        if roles[c.id] == "respondent":
            mine[c.id] = (c, "respondent")
    return list(mine.values())


def _may_wait(claim: Claim, role: str) -> bool:
    return (
        claim.status in OPEN_STATUSES
        or (claim.status == "submitted" and claim.more_evidence_requested_at is not None)
        or (claim.status == "unanswered" and role == "respondent")
    )


async def dispute_moves(
    session: AsyncSession, user: User, mine: list[tuple[Claim, str]] | None = None
) -> list[DisputeMove]:
    claims = mine if mine is not None else await my_claims(session, user)
    live = [(c, role) for c, role in claims if _may_wait(c, role)]
    if not live:
        return []
    ids = [c.id for c, _ in live]
    entries = await turns.entries_of(session, ids)
    proposals = {
        row.claim_id: row
        for row in await session.execute(
            select(
                ClaimResolution.claim_id,
                ClaimResolution.proposed_role,
                ClaimResolution.created_at,
            ).where(
                ClaimResolution.claim_id.in_(ids),
                ClaimResolution.accepted_at.is_(None),
                ClaimResolution.cancelled_at.is_(None),
            )
        )
    }
    out: list[DisputeMove] = []
    for claim, role in live:
        thread, turn = await claim_turns(session, claim, role, entries.get(claim.id, []))
        proposal = proposals.get(claim.id)
        proposal_at = None
        mine_to_answer = proposal is not None and proposal.proposed_role != role
        if claim.status in OPEN_STATUSES and mine_to_answer:
            kind, proposal_at = "dispute_proposal", proposal.created_at
        elif turn.can_write and turn.late_reply:
            kind = "dispute_late"
        elif turn.can_write and turn.state == "in_review":
            kind = "dispute_evidence"
        elif turn.can_write and turn.state == "open":
            kind = "dispute_turn"
        else:
            continue
        out.append(DisputeMove(claim, role, kind, thread, turn, proposal_at))
    return out
