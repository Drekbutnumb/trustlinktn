"""Reporter credibility: applied automatically when a claim closes (outbox "claim.closed").

- Claim held up (not answered / not contradicted): + gain
- Claim led to a settlement: + small gain
- Contradicted / dismissed: the outcome's penalty; "manipulated evidence" adds a strike
- Enough strikes: filing is suspended automatically (appealable)
- Appeals that overturn an outcome reverse its effect (and lift the automatic
  filing suspension when the strikes drop below the limit again)
Idempotent: one event per (claim, decision): key "<outcome>@<when it was decided>",
so a claim reopened and closed again with the same outcome counts again.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimOutcome
from app.models.credibility import CredibilityEvent, ReporterCredibility
from app.models.users import User, UserSanction
from app.services.audit import audit
from app.services.sanctions import SanctionService, active_kinds
from app.services.settings import get_setting

REVERSAL = "reversal:"


def decision_key(claim: Claim) -> str:
    """One key per closure (at most 32 + 22 chars; "reversal:" + key fits in 64)."""
    code = claim.outcome_code or ""
    if claim.outcome_set_at is None:
        return code
    return f"{code}@{claim.outcome_set_at.astimezone(UTC):%Y%m%dT%H%M%S%f}"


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
    key = decision_key(claim)
    if not await _record(session, claim.claimant_user_id, claim.id, key, delta, strike):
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


async def reverse_outcome(
    session: AsyncSession,
    claim: Claim,
    outcome_code: str,
    actor: User | None = None,
    reason: str | None = None,
) -> None:
    """The outcome was overturned (appeal) or undone (late reply): undo the credibility
    effect of its latest closure that isn't reversed yet. Call it before or after
    clearing the claim's outcome; actor = the moderator deciding (None = system)."""
    events = list(
        await session.scalars(
            select(CredibilityEvent)
            .where(CredibilityEvent.claim_id == claim.id)
            .order_by(CredibilityEvent.created_at.desc())
        )
    )
    reversed_keys = {e.key.removeprefix(REVERSAL) for e in events if e.key.startswith(REVERSAL)}
    event = next(
        (
            e
            for e in events
            if (e.key == outcome_code or e.key.startswith(f"{outcome_code}@"))
            and e.key not in reversed_keys
        ),
        None,
    )
    if event is None:
        return
    if not await _record(
        session,
        event.user_id,
        claim.id,
        f"{REVERSAL}{event.key}",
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
    if event.strike_delta > 0:
        await _lift_strike_suspension(session, event.user_id, cred.strikes, actor, reason)


async def _lift_strike_suspension(
    session: AsyncSession,
    user_id: uuid.UUID,
    strikes: int,
    actor: User | None,
    reason: str | None,
) -> None:
    """The automatic filing suspension ends when a strike is reversed below the limit."""
    if strikes >= int(await get_setting(session, "strikes_to_suspend_filing")):
        return
    now = datetime.now(UTC)
    rows = await session.scalars(
        select(UserSanction).where(
            UserSanction.user_id == user_id,
            UserSanction.source == "strikes",
            UserSanction.kind == "filing_suspended",
            UserSanction.lifted_at.is_(None),
        )
    )
    for sanction in rows:
        if sanction.ends_at is not None and sanction.ends_at <= now:
            continue
        sanction.lifted_at = now
        sanction.lifted_by = actor.id if actor else None
        sanction.lift_reason = reason or "strike reversed"
        audit(
            session,
            actor.id if actor else None,
            "sanction.lift.strikes_reversed",
            "user",
            user_id,
            {"reason": sanction.lift_reason, "sanction_id": str(sanction.id)},
        )
    await session.flush()
