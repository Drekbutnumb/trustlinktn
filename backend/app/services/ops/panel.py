from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.system import ClientError, OutboxJob
from app.services.ai import provider
from app.services.ops import client_errors, metrics
from app.services.outbox import HANDLERS
from app.services.settings import get_setting


@dataclass
class OutboxState:
    waiting: int
    failing: int
    oldest_waiting_seconds: int | None


@dataclass
class AiEngine:
    ai_enabled: bool
    external_enabled: bool
    configured: list[str]
    engine: str
    provider: str | None


@dataclass
class ClientErrorsState:
    last_24h: int
    recent: list[ClientError]


@dataclass
class HealthPanel:
    generated_at: datetime
    traffic: metrics.Traffic
    worker: metrics.WorkerState
    outbox: OutboxState
    ai: AiEngine
    client_errors: ClientErrorsState


async def silent_after(session: AsyncSession) -> int:
    return int(await get_setting(session, "ops_worker_silent_after_seconds"))


async def outbox_state(session: AsyncSession, now: datetime) -> OutboxState:
    waiting, oldest = (
        await session.execute(
            select(func.count(), func.min(OutboxJob.created_at)).where(
                OutboxJob.dispatched_at.is_(None),
                OutboxJob.job_type.in_(HANDLERS),
                OutboxJob.last_error.is_(None),
            )
        )
    ).one()
    failing = await session.scalar(
        select(func.count()).select_from(OutboxJob).where(OutboxJob.last_error.is_not(None))
    )
    return OutboxState(
        waiting=int(waiting or 0),
        failing=int(failing or 0),
        oldest_waiting_seconds=max(0, int((now - oldest).total_seconds())) if oldest else None,
    )


async def ai_engine(session: AsyncSession, redis: Redis) -> AiEngine:
    status = await provider.status(session, redis)
    available = [
        p.name
        for name in status.order
        for p in status.providers
        if p.name == name and p.configured and not p.cooling_down
    ]
    external = status.ai_enabled and status.any_available and bool(available)
    return AiEngine(
        ai_enabled=get_settings().ai_enabled,
        external_enabled=status.external_enabled,
        configured=[p.name for p in status.providers if p.configured],
        engine="external" if external else "internal",
        provider=available[0] if external else None,
    )


async def build(session: AsyncSession, redis: Redis, now: datetime | None = None) -> HealthPanel:
    now = now or datetime.now(UTC)
    window = int(await get_setting(session, "ops_metrics_window_minutes"))
    top = int(await get_setting(session, "ops_metrics_top_routes"))
    shown = int(await get_setting(session, "ops_client_errors_shown"))
    ts = now.timestamp()
    return HealthPanel(
        generated_at=now,
        traffic=await metrics.read(redis, window, top, now=ts),
        worker=await metrics.worker_state(redis, await silent_after(session), now=ts),
        outbox=await outbox_state(session, now),
        ai=await ai_engine(session, redis),
        client_errors=ClientErrorsState(
            last_24h=await client_errors.count_since(session, now - timedelta(hours=24)),
            recent=await client_errors.recent(session, shown),
        ),
    )
