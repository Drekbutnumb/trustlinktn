from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.deps import DbSession, RedisDep, require_role
from app.models.users import User
from app.services.health import WorkerReport
from app.services.ops import metrics, panel

router = APIRouter(prefix="/api/v1/admin/health", tags=["health panel"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


class MinuteOut(BaseModel):
    """One minute of requests: how many, how many ended in a server error (5xx)."""

    at: datetime
    count: int
    errors_5xx: int


class RouteOut(BaseModel):
    """One route template (never a raw path): requests, server errors and timings. p50 and p95
    are the upper bound of the latency bucket they fall in (`buckets_ms`); null above the last."""

    route: str
    count: int
    errors_5xx: int
    p50_ms: int | None
    p95_ms: int | None


class TrafficOut(BaseModel):
    """The API's requests over the window, from rolling per-minute counters kept 24 h."""

    window_minutes: int
    total: int
    errors_5xx: int
    p50_ms: int | None
    p95_ms: int | None
    buckets_ms: list[int]
    per_minute: list[MinuteOut]
    routes: list[RouteOut]


class OutboxOut(BaseModel):
    """The background work queue: jobs waiting for the worker and jobs whose last try failed."""

    waiting: int
    failing: int
    oldest_waiting_seconds: int | None


class AiEngineOut(BaseModel):
    """Which engine answers the AI tasks now: an external provider (its name) or the internal
    models and rules. Never a key."""

    ai_enabled: bool
    external_enabled: bool
    configured: list[str]
    engine: Literal["external", "internal"]
    provider: str | None


class ClientErrorRowOut(BaseModel):
    """An error reported by the website or the app, already scrubbed of numbers and e-mails."""

    id: str
    at: datetime
    source: str
    context: str
    message: str
    stack: str | None
    route: str | None
    build: str | None
    request_id: str | None


class ClientErrorsOut(BaseModel):
    """Client errors: the count of the last 24 h and the newest ones."""

    last_24h: int
    recent: list[ClientErrorRowOut]


class HealthPanelOut(BaseModel):
    """Everything the Santé part of Modération > Système shows."""

    generated_at: datetime
    traffic: TrafficOut
    worker: WorkerReport
    outbox: OutboxOut
    ai: AiEngineOut
    client_errors: ClientErrorsOut


@router.get("/metrics", response_model=HealthPanelOut, summary="The live health panel")
async def get_health_metrics(_: Staff, session: DbSession, redis: RedisDep) -> HealthPanelOut:
    """Staff (moderator or admin). Requests per minute, 5xx, p50 / p95 per route template over
    `ops_metrics_window_minutes`, the worker's last heartbeat (silent after
    `ops_worker_silent_after_seconds`), the outbox depth, the AI engine in use and the newest
    client errors. Counts and timings only: no account, number, name or raw URL.
    Errors: `401 unauthorized`, `403 forbidden`."""
    p = await panel.build(session, redis)
    t = p.traffic
    return HealthPanelOut(
        generated_at=p.generated_at,
        traffic=TrafficOut(
            window_minutes=t.window_minutes,
            total=t.total,
            errors_5xx=t.errors_5xx,
            p50_ms=t.p50_ms,
            p95_ms=t.p95_ms,
            buckets_ms=list(metrics.BUCKETS_MS),
            per_minute=[
                MinuteOut(at=m.at, count=m.count, errors_5xx=m.errors_5xx) for m in t.per_minute
            ],
            routes=[
                RouteOut(
                    route=r.route,
                    count=r.count,
                    errors_5xx=r.errors_5xx,
                    p50_ms=r.p50_ms,
                    p95_ms=r.p95_ms,
                )
                for r in t.routes
            ],
        ),
        worker=WorkerReport(
            last_seen_at=p.worker.last_seen_at,
            seconds_ago=p.worker.seconds_ago,
            silent=p.worker.silent,
            silent_after_seconds=p.worker.silent_after_seconds,
        ),
        outbox=OutboxOut(
            waiting=p.outbox.waiting,
            failing=p.outbox.failing,
            oldest_waiting_seconds=p.outbox.oldest_waiting_seconds,
        ),
        ai=AiEngineOut(
            ai_enabled=p.ai.ai_enabled,
            external_enabled=p.ai.external_enabled,
            configured=p.ai.configured,
            engine="external" if p.ai.engine == "external" else "internal",
            provider=p.ai.provider,
        ),
        client_errors=ClientErrorsOut(
            last_24h=p.client_errors.last_24h,
            recent=[
                ClientErrorRowOut(
                    id=str(e.id),
                    at=e.created_at,
                    source=e.source,
                    context=e.context,
                    message=e.message,
                    stack=e.stack,
                    route=e.route,
                    build=e.build,
                    request_id=e.request_id,
                )
                for e in p.client_errors.recent
            ],
        ),
    )
