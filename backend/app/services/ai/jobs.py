import logging
import uuid

from arq import cron
from arq.worker import Retry, func

from app.core.crypto import get_crypto
from app.services import outbox

logger = logging.getLogger(__name__)

FUNCTIONS: list = []
CRONS: list = []


async def ai_models_warm(ctx: dict) -> dict:
    from app.services.ai.training import warm_models_job

    return await warm_models_job(ctx)


async def ai_models_nightly_retrain(ctx: dict) -> dict:
    from app.services.ai.training import retrain_models_job

    return await retrain_models_job(ctx)


CRONS += [
    cron(ai_models_warm, minute={12}, run_at_startup=True),
    cron(ai_models_nightly_retrain, hour={3}, minute={30}, run_at_startup=False),
]


EVIDENCE_POLL_SECONDS = 30
ANALYZE_MAX_TRIES = 60


def _track_failures_but_retries(fn):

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
    from app.services.ai.community_ai import analyze_media
    from app.services.community.media import MediaService

    async with ctx["session_factory"]() as session:
        media = MediaService(session, None, ctx["s3"], None, ctx["bucket"])
        embedded = await media.embed_store_photo(uuid.UUID(media_id))
        result = await analyze_media(session, uuid.UUID(media_id))
        await session.commit()
        return f"{embedded}; {result}"


async def run_watcher(ctx: dict) -> dict:
    from app.services.ai.watcher import run

    async with ctx["session_factory"]() as session:
        summary = await run(session, nightly=False)
        await session.commit()
        return summary


async def run_watcher_nightly(ctx: dict) -> dict:
    from app.services.ai.watcher import run

    async with ctx["session_factory"]() as session:
        summary = await run(session, nightly=True)
        await session.commit()
        return summary


FUNCTIONS += [
    func(analyze_claim_job, name="analyze_claim_job", max_tries=ANALYZE_MAX_TRIES),
    community_post_ai_job,
    community_comment_ai_job,
    community_media_ai_job,
]
CRONS += [
    cron(run_watcher, hour=set(range(24)) - {3}, minute={42}, run_at_startup=False),
    cron(run_watcher_nightly, hour={3}, minute={42}, run_at_startup=False),
]
