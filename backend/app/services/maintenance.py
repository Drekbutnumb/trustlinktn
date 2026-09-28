"""Scheduled jobs (run by the worker's cron)."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, Evidence
from app.models.ownership import OPEN_CHALLENGE_STATUSES, OwnershipChallenge
from app.models.system import OutboxJob

logger = logging.getLogger(__name__)

PENDING_UPLOAD_TTL = timedelta(hours=24)


async def close_unanswered(session: AsyncSession) -> int:
    """Response window passed with no answer -> outcome "Not answered"."""
    now = datetime.now(UTC)
    claims = list(
        await session.scalars(
            select(Claim)
            .where(
                Claim.status == "awaiting_response",
                Claim.response_deadline.is_not(None),
                Claim.response_deadline < now,
            )
            .with_for_update(skip_locked=True)
        )
    )
    for claim in claims:
        claim.status = "unanswered"
        claim.outcome_code = "unanswered"
        claim.outcome_set_at = now
        claim.resolved_at = now
        session.add(OutboxJob(job_type="claim.closed", payload={"claim_id": str(claim.id)}))
    await session.flush()
    return len(claims)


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
