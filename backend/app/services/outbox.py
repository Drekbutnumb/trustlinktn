"""Outbox dispatcher: moves saved jobs from Postgres to the Redis queue.

Jobs are written in the same transaction as the data they're about, so a job can
never be lost or run for data that was rolled back. Each row is enqueued with a
job id derived from the row id and its run number, so a crash between enqueue and
marking the row can't create a duplicate job, while a real retry gets a new id.

A job that raises in the worker (functions wrapped with @track_failures) goes back
to the table with last_error set: it is retried up to MAX_ATTEMPTS runs, then waits
for an admin retry ("failing" in the admin dashboard).

Job types without a handler (e.g. a hypothetical "store.renamed" written before
its worker function exists) are "parked": they wait in the table until one is
registered. claim.submitted has a handler (AI claim analysis, ai/events.py).

A job whose payload carries `run_after` (an ISO time) is held until then (quiet hours, see
services/preferences).
"""

import functools
import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import DateTime, cast, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import OutboxJob
from app.services.account_data.events import OUTBOX as _ACCOUNT_DATA_OUTBOX
from app.services.ai.events import OUTBOX as _AI_OUTBOX
from app.services.buyer_reports.events import OUTBOX as _BUYER_REPORTS_OUTBOX
from app.services.catalogue.events import OUTBOX as _CATALOGUE_OUTBOX
from app.services.community.events import OUTBOX as _COMMUNITY_OUTBOX
from app.services.email_verification import OUTBOX as _EMAIL_OUTBOX
from app.services.preferences.events import OUTBOX as _NOTIFICATION_OUTBOX
from app.services.saved_alerts.events import OUTBOX as _SAVED_ALERTS_OUTBOX
from app.services.store_market.events import OUTBOX as _STORE_MARKET_OUTBOX
from app.services.store_notices.events import OUTBOX as _STORE_NOTICES_OUTBOX

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 5  # worker runs of one job before it waits for an admin retry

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
    "cluster.changed": (
        "recompute_clusters_job",
        lambda p: {"cluster_ids": p["cluster_ids"], "dropped": p.get("dropped", [])},
    ),
}

# Module events (each module owns its job types).
HANDLERS.update(_COMMUNITY_OUTBOX)
HANDLERS.update(_AI_OUTBOX)
HANDLERS.update(_BUYER_REPORTS_OUTBOX)
HANDLERS.update(_CATALOGUE_OUTBOX)
HANDLERS.update(_EMAIL_OUTBOX)
HANDLERS.update(_NOTIFICATION_OUTBOX)
HANDLERS.update(_SAVED_ALERTS_OUTBOX)
HANDLERS.update(_ACCOUNT_DATA_OUTBOX)
HANDLERS.update(_STORE_MARKET_OUTBOX)
HANDLERS.update(_STORE_NOTICES_OUTBOX)

Enqueue = Callable[..., Awaitable[Any]]


def _due():
    """A job whose payload has a `run_after` (an ISO time) waits in the table until then (a
    notification held for the end of someone's quiet hours); the others are due at once."""
    run_after = OutboxJob.payload["run_after"].astext
    return or_(run_after.is_(None), cast(run_after, DateTime(timezone=True)) <= func.now())


async def dispatch(session: AsyncSession, enqueue: Enqueue, batch: int = 100) -> int:
    rows = list(
        await session.scalars(
            select(OutboxJob)
            .where(
                OutboxJob.dispatched_at.is_(None),
                OutboxJob.job_type.in_(HANDLERS),
                or_(OutboxJob.last_error.is_(None), OutboxJob.attempts < MAX_ATTEMPTS),
                _due(),
            )
            .order_by(OutboxJob.created_at)
            .limit(batch)
            .with_for_update(skip_locked=True)  # several dispatchers can run safely
        )
    )
    sent = 0
    for row in rows:
        function, to_kwargs = HANDLERS[row.job_type]
        run = row.attempts + 1  # attempts = runs handed to the worker
        try:
            await enqueue(function, _job_id=f"outbox:{row.id}:{run}", **to_kwargs(row.payload))
        except Exception as exc:  # Redis down: retry next round
            row.last_error = repr(exc)[:500]
            logger.warning("outbox %s not dispatched: %r", row.id, exc)
            continue
        row.attempts = run
        row.dispatched_at = datetime.now(UTC)
        row.last_error = None
        sent += 1
    await session.flush()
    return sent


def outbox_row_id(job_id: object) -> uuid.UUID | None:
    """'outbox:<row id>:<run>' (or the older 'outbox:<row id>') -> row id."""
    parts = str(job_id or "").split(":")
    if len(parts) < 2 or parts[0] != "outbox":
        return None
    try:
        return uuid.UUID(parts[1])
    except ValueError:
        return None


async def record_failure(session: AsyncSession, job_id: object, exc: BaseException) -> bool:
    """A worker job raised: put its row back in the table with the error."""
    row_id = outbox_row_id(job_id)
    if row_id is None:
        return False
    await session.execute(
        update(OutboxJob)
        .where(OutboxJob.id == row_id)
        .values(dispatched_at=None, last_error=f"worker: {exc!r}"[:500])
    )
    await session.commit()
    return True


def track_failures(fn):
    """Decorator for worker job functions: a failure is recorded on the outbox row
    (so it is retried and shows as failing), then re-raised for the worker log."""

    @functools.wraps(fn)
    async def wrapper(ctx: dict, *args, **kwargs):
        try:
            return await fn(ctx, *args, **kwargs)
        except Exception as exc:
            try:
                async with ctx["session_factory"]() as session:
                    await record_failure(session, ctx.get("job_id"), exc)
            except Exception:
                logger.exception("could not record the failure of %s", ctx.get("job_id"))
            raise

    return wrapper
