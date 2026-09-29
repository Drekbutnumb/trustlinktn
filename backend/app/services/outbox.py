"""Outbox dispatcher: moves saved jobs from Postgres to the Redis queue.

Jobs are written in the same transaction as the data they're about, so a job can
never be lost or run for data that was rolled back. Each row is enqueued with a
job id derived from the row id, so a crash between enqueue and marking the row
can't create a duplicate job.

Job types without a handler yet (e.g. claim.submitted before the AI pipeline
exists) simply wait in the table until one is registered.
"""

import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import OutboxJob

logger = logging.getLogger(__name__)

# job_type -> (worker function name, payload -> kwargs)
HANDLERS: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "evidence.uploaded": ("process_evidence_job", lambda p: {"evidence_id": p["evidence_id"]}),
    "ownership.check": ("check_ownership_job", lambda p: {"challenge_id": p["challenge_id"]}),
    "claim.approved": ("notify_claim_approved_job", lambda p: {"claim_id": p["claim_id"]}),
    "claim.closed": ("apply_claim_closed_job", lambda p: {"claim_id": p["claim_id"]}),
    "claim.reopened": ("recompute_score_job", lambda p: {"claim_id": p["claim_id"]}),
    "claim.entry_added": ("recompute_score_job", lambda p: {"claim_id": p["claim_id"]}),
    "image.index": ("index_image_job", lambda p: {"image_id": p["image_id"]}),
    "profile.snapshot": ("snapshot_profile_job", lambda p: {"profile_id": p["profile_id"]}),
}

Enqueue = Callable[..., Awaitable[Any]]


async def dispatch(session: AsyncSession, enqueue: Enqueue, batch: int = 100) -> int:
    rows = list(
        await session.scalars(
            select(OutboxJob)
            .where(OutboxJob.dispatched_at.is_(None), OutboxJob.job_type.in_(HANDLERS))
            .order_by(OutboxJob.created_at)
            .limit(batch)
            .with_for_update(skip_locked=True)  # several dispatchers can run safely
        )
    )
    sent = 0
    for row in rows:
        function, to_kwargs = HANDLERS[row.job_type]
        row.attempts += 1
        try:
            await enqueue(function, _job_id=f"outbox:{row.id}", **to_kwargs(row.payload))
        except Exception as exc:  # Redis down: retry next round
            row.last_error = repr(exc)[:500]
            logger.warning("outbox %s not dispatched: %r", row.id, exc)
            continue
        row.dispatched_at = datetime.now(UTC)
        row.last_error = None
        sent += 1
    await session.flush()
    return sent
