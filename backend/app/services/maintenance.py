"""Scheduled jobs (run by the worker's cron)."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import exists, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimResolution, Evidence
from app.models.images import Notification
from app.models.ownership import OPEN_CHALLENGE_STATUSES, OwnershipChallenge
from app.models.system import OutboxJob
from app.services import turns
from app.services.catalogue import products as catalogue_products
from app.services.dispute_notices import notify_followers
from app.services.inbox import notify_user
from app.services.outcomes import notify_parties
from app.services.parties import respondent_user_ids
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

PENDING_UPLOAD_TTL = timedelta(hours=24)


def _open_resolution(proposed_role: str | None = None):
    cond = [
        ClaimResolution.claim_id == Claim.id,
        ClaimResolution.accepted_at.is_(None),
        ClaimResolution.cancelled_at.is_(None),
    ]
    if proposed_role:
        cond.append(ClaimResolution.proposed_role == proposed_role)
    return exists().where(*cond)


async def close_unanswered(session: AsyncSession) -> int:
    """Response window passed with no answer -> outcome "Not answered".
    A settlement the respondent proposed counts as engaging: that claim stays open."""
    now = datetime.now(UTC)
    claims = list(
        await session.scalars(
            select(Claim)
            .where(
                Claim.status == "awaiting_response",
                Claim.response_deadline.is_not(None),
                Claim.response_deadline < now,
                ~_open_resolution("respondent"),
            )
            .with_for_update(skip_locked=True)
        )
    )
    for claim in claims:
        claim.status = "unanswered"
        claim.outcome_code = "unanswered"
        claim.outcome_set_at = now
        claim.resolved_at = now
        await session.execute(
            update(ClaimResolution)
            .where(
                ClaimResolution.claim_id == claim.id,
                ClaimResolution.accepted_at.is_(None),
                ClaimResolution.cancelled_at.is_(None),
            )
            .values(cancelled_at=now)
        )
        session.add(OutboxJob(job_type="claim.closed", payload={"claim_id": str(claim.id)}))
        await notify_parties(
            session, claim, "claim.outcome", {"claim_id": str(claim.id), "outcome": "unanswered"}
        )
        await notify_followers(session, claim, "outcome")
    await session.flush()
    return len(claims)


async def remind_deadlines(session: AsyncSession) -> int:
    """In-app reminder to the respondent when the reply deadline is close (once per
    claim and person). Returns how many reminders were added."""
    days = int(await get_setting(session, "claim_deadline_reminder_days"))
    now = datetime.now(UTC)
    claims = list(
        await session.scalars(
            select(Claim).where(
                Claim.status == "awaiting_response",
                Claim.response_deadline > now,
                Claim.response_deadline <= now + timedelta(days=days),
            )
        )
    )
    sent = 0
    for claim in claims:
        for user_id in await respondent_user_ids(session, claim):
            already = await session.scalar(
                select(Notification.id).where(
                    Notification.user_id == user_id,
                    Notification.kind == "claim.deadline_soon",
                    Notification.payload["claim_id"].astext == str(claim.id),
                )
            )
            if already:
                continue
            await notify_user(
                session,
                user_id,
                "claim.deadline_soon",
                {"claim_id": str(claim.id), "deadline": claim.response_deadline.isoformat()},
            )
            sent += 1
    await session.flush()
    return sent


async def alert_overdue_turns(session: AsyncSession) -> int:
    """A turn of an answered dispute ran out of time (not the first answer, which closes the
    claim as "Not answered" above): tell the moderators once. The rules are in
    services/turns.py. Returns how many notices were added."""
    return await turns.alert_overdue_turns(session)


async def expire_pending_uploads(session: AsyncSession, s3, bucket: str) -> int:
    """Uploads never confirmed within 24h: reject the row, remove any stray object."""
    cutoff = datetime.now(UTC) - PENDING_UPLOAD_TTL
    rows = list(
        await session.scalars(
            select(Evidence)
            .where(Evidence.status == "pending_upload", Evidence.created_at < cutoff)
            .with_for_update(skip_locked=True)
        )
    )
    for ev in rows:
        ev.status = "rejected"
        try:
            await asyncio.to_thread(s3.delete_object, Bucket=bucket, Key=ev.storage_key)
        except Exception as exc:
            logger.warning("could not delete stray upload %s: %r", ev.storage_key, exc)
    await session.flush()
    return len(rows)


async def expire_ownership_challenges(session: AsyncSession) -> int:
    """Unused verification codes stop working after their window (pending review stays)."""
    rows = list(
        await session.scalars(
            select(OwnershipChallenge)
            .where(
                OwnershipChallenge.status.in_(
                    [s for s in OPEN_CHALLENGE_STATUSES if s != "pending_review"]
                ),
                OwnershipChallenge.expires_at < datetime.now(UTC),
            )
            .with_for_update(skip_locked=True)
        )
    )
    for challenge in rows:
        challenge.status = "expired"
    await session.flush()
    return len(rows)


async def end_promotions(session: AsyncSession) -> int:
    """Promotions whose end date came: the price goes back to the real one (`promo_ended`).
    The rules are in services/catalogue/products.py. Returns how many ended."""
    return await catalogue_products.end_promotions(session)


async def release_scheduled_products(session: AsyncSession) -> int:
    """Scheduled products whose day came go online (`published`). Returns how many."""
    return await catalogue_products.release_scheduled(session)


async def run_catalogue_schedule(session: AsyncSession) -> int:
    """The catalogue's two periodic jobs in one run (the worker's cron calls this every few
    minutes): releases first, then ends promotions. Returns how many products changed."""
    released = await release_scheduled_products(session)
    return released + await end_promotions(session)
