import asyncio
import logging
import uuid
from typing import ClassVar

from arq import cron
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.db import SessionLocal, engine
from app.models.images import Image
from app.models.ownership import OwnershipChallenge
from app.services import email_verification, embeddings, maintenance, order_jobs, outbox
from app.services.account_data import jobs as account_data_jobs
from app.services.ai import jobs as ai_jobs
from app.services.buyer_reports import jobs as buyer_reports_jobs
from app.services.catalogue import jobs as catalogue_jobs
from app.services.community import jobs as community_jobs
from app.services.credibility import apply_claim_closed
from app.services.email import get_email_sender
from app.services.evidence_processing import process_evidence
from app.services.image_index import ImageIndexService
from app.services.lookalike import jobs as lookalike_jobs
from app.services.messaging import get_notifier
from app.services.notifications import notify_claim_approved
from app.services.ops import jobs as ops_jobs
from app.services.ops import metrics as ops_metrics
from app.services.preferences import jobs as preferences_jobs
from app.services.public_disputes import label_names_later
from app.services.sanctions import end_expired_account_suspensions
from app.services.saved_alerts import jobs as saved_alerts_jobs
from app.services.store_analysis import jobs as store_analysis_jobs
from app.services.store_check import StoreCheckService
from app.services.store_market import jobs as store_market_jobs
from app.services.store_notices import jobs as store_notices_jobs
from app.services.store_prefill import StorePrefillService
from app.services.store_settings import jobs as store_settings_jobs
from app.services.store_today import jobs as store_today_jobs
from app.services.trust_score import TrustScoreService
from app.storage import create_s3_client

logger = logging.getLogger(__name__)


async def startup(ctx: dict) -> None:
    ctx["session_factory"] = SessionLocal
    ctx["s3"] = create_s3_client()
    ctx["bucket"] = get_settings().s3_bucket_evidence
    if not await asyncio.to_thread(embeddings.warm_up):
        logger.warning(
            "image model unavailable: run `uv run python -m app.services.embeddings` once online"
        )
    try:
        await asyncio.to_thread(_warm_up_ocr)
    except Exception as exc:
        logger.warning("OCR engine unavailable (evidence is processed without text): %r", exc)


def _warm_up_ocr() -> None:
    from PIL import Image as PILImage

    from app.services.ocr import get_ocr_engine

    get_ocr_engine().read(PILImage.new("RGB", (64, 32), "white"))


async def shutdown(ctx: dict) -> None:
    await engine.dispose()


@outbox.track_failures
async def process_evidence_job(ctx: dict, evidence_id: str) -> str:
    async with ctx["session_factory"]() as session:
        result = await process_evidence(session, ctx["s3"], ctx["bucket"], uuid.UUID(evidence_id))
        await session.commit()
        return result


@outbox.track_failures
async def check_ownership_job(ctx: dict, challenge_id: str) -> str:
    async with ctx["session_factory"]() as session:
        svc = StoreCheckService(session, ctx["s3"], ctx["bucket"], get_crypto())
        result = await svc.run_check(uuid.UUID(challenge_id))
        await session.commit()
        if result == "verified":
            challenge = await session.get(OwnershipChallenge, uuid.UUID(challenge_id))
            if challenge is not None:
                await _prefill(ctx, session).adopt_page_picture(challenge.profile_id)
                await session.commit()
        return result


@outbox.track_failures
async def notify_claim_approved_job(ctx: dict, claim_id: str) -> str:
    async with ctx["session_factory"]() as session:
        await TrustScoreService(session).recompute_for_claim(uuid.UUID(claim_id))
        await session.commit()
        return await notify_claim_approved(
            session, get_notifier(), get_crypto(), uuid.UUID(claim_id)
        )


@outbox.track_failures
async def label_names_job(ctx: dict, claim_id: str, entry_id: str | None = None) -> str:
    async with ctx["session_factory"]() as session:
        done = await label_names_later(
            session, uuid.UUID(claim_id), uuid.UUID(entry_id) if entry_id else None
        )
        await session.commit()
        return "labelled" if done else "ignored"


@outbox.track_failures
async def recompute_score_job(ctx: dict, claim_id: str) -> str:
    async with ctx["session_factory"]() as session:
        row = await TrustScoreService(session).recompute_for_claim(uuid.UUID(claim_id))
        await session.commit()
        return row.tier if row else "ignored"


async def recompute_all_scores(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        n = await TrustScoreService(session).recompute_all()
        await session.commit()
        return n


@outbox.track_failures
async def recompute_clusters_job(
    ctx: dict, cluster_ids: list[str], dropped: list[str] | None = None
) -> int:
    async with ctx["session_factory"]() as session:
        n = await TrustScoreService(session).recompute_clusters(cluster_ids, dropped or [])
        await session.commit()
        return n


@outbox.track_failures
async def apply_claim_closed_job(ctx: dict, claim_id: str) -> str:
    async with ctx["session_factory"]() as session:
        result = await apply_claim_closed(session, ctx["redis"], uuid.UUID(claim_id))
        await TrustScoreService(session).recompute_for_claim(uuid.UUID(claim_id))
        await session.commit()
        return result


@outbox.track_failures
async def index_image_job(ctx: dict, image_id: str) -> str:
    async with ctx["session_factory"]() as session:
        svc = ImageIndexService(session, ctx["s3"], ctx["bucket"], get_crypto())
        image = await session.get(Image, uuid.UUID(image_id))
        profile_id = image.profile_id if image and image.source == "store_photo" else None
        result = await svc.index(uuid.UUID(image_id))
        await session.commit()
        if result in ("indexed", "duplicate") and profile_id:
            await _prefill(ctx, session).adopt_page_picture(profile_id)
            await session.commit()
        return result


def _prefill(ctx: dict, session) -> StorePrefillService:
    if "s3_public" not in ctx:
        ctx["s3_public"] = create_s3_client(public=True)
    return StorePrefillService(session, ctx["s3"], ctx["s3_public"], ctx["bucket"])


@outbox.track_failures
async def snapshot_profile_job(ctx: dict, profile_id: str) -> str:
    async with ctx["session_factory"]() as session:
        svc = StoreCheckService(session, ctx["s3"], ctx["bucket"], get_crypto())
        result = await svc.snapshot_if_stale(uuid.UUID(profile_id))
        await session.commit()
        return result


@outbox.track_failures
async def send_email_verification_job(ctx: dict, user_id: str) -> str:
    async with ctx["session_factory"]() as session:
        svc = email_verification.EmailVerificationService(
            session, get_crypto(), get_email_sender(), get_settings()
        )
        result = await svc.run_job(uuid.UUID(user_id))
        await session.commit()
        return result


async def dispatch_outbox(ctx: dict) -> int:
    try:
        await ops_metrics.beat(ctx["redis"])
    except Exception as exc:
        logger.warning("worker heartbeat not written: %r", exc)
    async with ctx["session_factory"]() as session:
        sent = await outbox.dispatch(session, ctx["redis"].enqueue_job)
        await session.commit()
        return sent


async def close_unanswered(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        n = await maintenance.close_unanswered(session)
        await session.commit()
        return n


async def remind_deadlines(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        n = await maintenance.remind_deadlines(session)
        await session.commit()
        return n


async def alert_overdue_turns(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        n = await maintenance.alert_overdue_turns(session)
        await session.commit()
        return n


async def order_timers(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        moved = await order_jobs.run_order_timers(session)
        await session.commit()
        return sum(moved.values())


async def expire_ownership_challenges(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        n = await maintenance.expire_ownership_challenges(session)
        await session.commit()
        return n


async def end_expired_suspensions(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        n = await end_expired_account_suspensions(session)
        await session.commit()
        return n


async def expire_pending_uploads(ctx: dict) -> int:
    async with ctx["session_factory"]() as session:
        n = await maintenance.expire_pending_uploads(session, ctx["s3"], ctx["bucket"])
        await session.commit()
        return n


def _redis_settings() -> RedisSettings:
    s = get_settings()
    return RedisSettings(
        host=s.redis_host,
        port=s.redis_port,
        password=s.redis_password.get_secret_value(),
        database=s.redis_db,
    )


class WorkerSettings:
    functions: ClassVar = [
        process_evidence_job,
        check_ownership_job,
        notify_claim_approved_job,
        label_names_job,
        apply_claim_closed_job,
        recompute_score_job,
        recompute_clusters_job,
        index_image_job,
        snapshot_profile_job,
        send_email_verification_job,
        *community_jobs.FUNCTIONS,
        *ai_jobs.FUNCTIONS,
        *catalogue_jobs.FUNCTIONS,
        *preferences_jobs.FUNCTIONS,
        *saved_alerts_jobs.FUNCTIONS,
        *account_data_jobs.FUNCTIONS,
        *store_settings_jobs.FUNCTIONS,
        *store_today_jobs.FUNCTIONS,
        *store_market_jobs.FUNCTIONS,
        *store_analysis_jobs.FUNCTIONS,
        *store_notices_jobs.FUNCTIONS,
        *buyer_reports_jobs.FUNCTIONS,
        *ops_jobs.FUNCTIONS,
    ]
    cron_jobs: ClassVar = [
        cron(dispatch_outbox, second=set(range(0, 60, 3)), run_at_startup=True),
        cron(close_unanswered, minute={0, 15, 30, 45}),
        cron(remind_deadlines, minute={5, 35}),
        cron(alert_overdue_turns, minute={10, 40}),
        cron(order_timers, minute=set(range(2, 60, 5))),
        cron(expire_pending_uploads, minute={7}),
        cron(expire_ownership_challenges, minute={17}),
        cron(end_expired_suspensions, minute={27}),
        cron(recompute_all_scores, hour={3}, minute={0}),
        *community_jobs.CRONS,
        *catalogue_jobs.CRONS,
        *saved_alerts_jobs.CRONS,
        *account_data_jobs.CRONS,
        *store_settings_jobs.CRONS,
        *store_today_jobs.CRONS,
        *store_analysis_jobs.CRONS,
        *store_notices_jobs.CRONS,
        *lookalike_jobs.CRONS,
        *ai_jobs.CRONS,
        *buyer_reports_jobs.CRONS,
        *ops_jobs.CRONS,
    ]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = _redis_settings()
    max_tries = 3
