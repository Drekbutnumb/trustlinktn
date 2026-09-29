"""Worker functions and cron jobs of the AI module (added to WorkerSettings)."""

import logging
import uuid

from arq import cron
from arq.worker import Retry, func

from app.core.crypto import get_crypto
from app.services import outbox

logger = logging.getLogger(__name__)

FUNCTIONS: list = []
CRONS: list = []


# ---------- a2: internal models ----------


async def ai_models_warm(ctx: dict) -> dict:
    """Worker start + hourly: every internal model exists (trained from the seed files
    if needed) and is loaded in the worker, so AI handlers answer in milliseconds."""
    from app.services.ai.training import warm_models_job

    return await warm_models_job(ctx)


async def ai_models_nightly_retrain(ctx: dict) -> dict:
    """Nightly: a new version of each model that got new real labels (moderators'
    decisions, staff examples, helpful answers); activated only if it doesn't do worse."""
    from app.services.ai.training import retrain_models_job

    return await retrain_models_job(ctx)


CRONS += [
    cron(ai_models_warm, minute={12}, run_at_startup=True),
    cron(ai_models_nightly_retrain, hour={3}, minute={30}, run_at_startup=False),
]


# ---------- a3: fast-track, community AI, watcher ----------

EVIDENCE_POLL_SECONDS = 30  # while a claim's evidence is still being processed
ANALYZE_MAX_TRIES = 60  # polls; the wait itself is bounded by ai_evidence_wait_minutes


def _track_failures_but_retries(fn):
    """outbox.track_failures, except that arq's Retry (waiting for evidence
    processing) is not a failure: the same job simply runs again later."""

    async def wrapper(ctx: dict, *args, **kwargs):
        try:
            return await fn(ctx, *args, **kwargs)
        except Retry:
            raise
        except Exception as exc:
            try:
                async with ctx["session_factory"]() as session:
                    await outbox.record_failure(session, ctx.get("job_id"), exc)
            except Exception:
                logger.exception("could not record the failure of %s", ctx.get("job_id"))
            raise

    return wrapper


async def _analyze_claim(ctx: dict, claim_id: str) -> str:
    from app.services.ai.fasttrack import analyze_claim

    last_try = ctx.get("job_try", 1) >= ANALYZE_MAX_TRIES - 1
    async with ctx["session_factory"]() as session:
        result = await analyze_claim(session, uuid.UUID(claim_id), get_crypto(), wait=not last_try)
        await session.commit()
    if result == "waiting":
        raise Retry(defer=EVIDENCE_POLL_SECONDS)
    return result


analyze_claim_job = _track_failures_but_retries(_analyze_claim)
analyze_claim_job.__name__ = analyze_claim_job.__qualname__ = "analyze_claim_job"


@outbox.track_failures
async def community_post_ai_job(ctx: dict, post_id: str) -> str:
    from app.services.ai.community_ai import analyze_post

    async with ctx["session_factory"]() as session:
        result = await analyze_post(session, uuid.UUID(post_id))
        await session.commit()
        return result


@outbox.track_failures
async def community_comment_ai_job(ctx: dict, comment_id: str) -> str:
    from app.services.ai.community_ai import analyze_comment

    async with ctx["session_factory"]() as session:
        result = await analyze_comment(session, uuid.UUID(comment_id))
        await session.commit()
        return result


@outbox.track_failures
async def community_media_ai_job(ctx: dict, media_id: str) -> str:
    """A store-post photo was indexed: add its image embedding (similar-photo matching,
    community module), then flag the post when the photo belongs to another store."""
    from app.services.ai.community_ai import analyze_media
    from app.services.community.media import MediaService

    async with ctx["session_factory"]() as session:
        media = MediaService(session, None, ctx["s3"], None, ctx["bucket"])
        embedded = await media.embed_store_photo(uuid.UUID(media_id))
        result = await analyze_media(session, uuid.UUID(media_id))
        await session.commit()
        return f"{embedded}; {result}"


async def run_watcher(ctx: dict) -> dict:
    """Hourly platform watcher (spikes, vote rings, sybil filings, stuck jobs, backlog)."""
    from app.services.ai.watcher import run

    async with ctx["session_factory"]() as session:
        summary = await run(session)
        await session.commit()
        return summary


FUNCTIONS += [
    func(analyze_claim_job, name="analyze_claim_job", max_tries=ANALYZE_MAX_TRIES),
    community_post_ai_job,
    community_comment_ai_job,
    community_media_ai_job,
]
CRONS += [cron(run_watcher, minute={42}, run_at_startup=False)]
