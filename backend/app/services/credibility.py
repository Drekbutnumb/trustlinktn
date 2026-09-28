"""Reporter credibility: applied automatically when a claim closes (outbox "claim.closed").

- Claim held up (not answered / not contradicted): + gain
- Claim led to a settlement: + small gain
- Contradicted / dismissed: the outcome's penalty; "manipulated evidence" adds a strike
- Enough strikes: filing is suspended automatically (appealable)
- Appeals that overturn an outcome reverse its effect
Idempotent: one event per (claim, outcome).
"""

import uuid

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimOutcome
from app.models.credibility import CredibilityEvent, ReporterCredibility
from app.services.sanctions import SanctionService, active_kinds
from app.services.settings import get_setting


async def get_or_create(session: AsyncSession, user_id: uuid.UUID) -> ReporterCredibility:
    start = float(await get_setting(session, "credibility_start"))
    await session.execute(
        insert(ReporterCredibility)
        .values(user_id=user_id, score=start)
        .on_conflict_do_nothing(index_elements=["user_id"])
    )
    return await session.get_one(ReporterCredibility, user_id, with_for_update=True)


async def score_of(session: AsyncSession, user_id: uuid.UUID) -> float:
    row = await session.get(ReporterCredibility, user_id)
    return row.score if row else float(await get_setting(session, "credibility_start"))


async def _delta_for(session: AsyncSession, outcome: ClaimOutcome) -> float:
    if outcome.category == "dismissed" or outcome.claimant_credibility_penalty:
        return -outcome.claimant_credibility_penalty
    if outcome.category == "resolved":
        return float(await get_setting(session, "credibility_gain_resolved"))
    return float(await get_setting(session, "credibility_gain_upheld"))


async def _record(
    session: AsyncSession,
    user_id: uuid.UUID,
    claim_id: uuid.UUID,
    key: str,
    delta: float,
    strike_delta: int,
) -> bool:
    inserted = await session.scalar(
        insert(CredibilityEvent)
        .values(user_id=user_id, claim_id=claim_id, key=key, delta=delta, strike_delta=strike_delta)
        .on_conflict_do_nothing(index_elements=["claim_id", "key"])
        .returning(CredibilityEvent.id)
    )
    return inserted is not None


async def apply_claim_closed(session: AsyncSession, redis, claim_id: uuid.UUID) -> str:
    claim = await session.get(Claim, claim_id)
    if claim is None or claim.outcome_code is None:
        return "ignored"
    outcome = await session.get_one(ClaimOutcome, claim.outcome_code)
    delta = await _delta_for(session, outcome)
    strike = 1 if outcome.claimant_strike else 0
    if not await _record(session, claim.claimant_user_id, claim.id, outcome.code, delta, strike):
        return "already_applied"

    cred = await get_or_create(session, claim.claimant_user_id)
    cred.score = min(1.0, max(0.0, cred.score + delta))
    cred.closed_claims += 1
    cred.dismissed += outcome.category == "dismissed"
    cred.strikes += strike
    await session.flush()

    limit = int(await get_setting(session, "strikes_to_suspend_filing"))
    if (
        strike
        and cred.strikes >= limit
        and "filing_suspended" not in await active_kinds(session, claim.claimant_user_id)
    ):
        days = int(await get_setting(session, "strike_suspension_days"))
        await SanctionService(session, redis).impose(
            None,
            claim.claimant_user_id,
            "filing_suspended",
            f"{cred.strikes} claims dismissed for manipulated or fake evidence",
            days,
            source="strikes",
        )
    return "applied"


async def reverse_outcome(session: AsyncSession, claim: Claim, outcome_code: str) -> None:
    """An appeal overturned this outcome: undo its credibility effect."""
    event = await session.scalar(
        select(CredibilityEvent).where(
            CredibilityEvent.claim_id == claim.id, CredibilityEvent.key == outcome_code
        )
    )
    if event is None:
        return
    if not await _record(
        session,
        event.user_id,
        claim.id,
        f"reversal:{outcome_code}",
        -event.delta,
        -event.strike_delta,
    ):
        return
    cred = await get_or_create(session, event.user_id)
    cred.score = min(1.0, max(0.0, cred.score - event.delta))
    cred.closed_claims = max(0, cred.closed_claims - 1)
    outcome = await session.get_one(ClaimOutcome, outcome_code)
    cred.dismissed = max(0, cred.dismissed - (outcome.category == "dismissed"))
    cred.strikes = max(0, cred.strikes - event.strike_delta)
    await session.flush()
