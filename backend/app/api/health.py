from functools import partial
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, Field

from app.api.deps import DbSession
from app.core.config import Settings, get_settings
from app.db import engine
from app.services.health import (
    Check,
    HealthReport,
    check_postgres,
    check_redis,
    check_storage,
    run_checks,
    worker_report,
)
from app.services.ops.panel import silent_after

router = APIRouter(tags=["health"])


def get_health_checks(
    request: Request, settings: Annotated[Settings, Depends(get_settings)]
) -> dict[str, Check]:
    state = request.app.state
    return {
        "postgres": partial(check_postgres, engine),
        "redis": partial(check_redis, state.redis),
        "storage": partial(check_storage, state.s3, settings.s3_bucket_evidence),
    }


@router.get(
    "/health",
    response_model=HealthReport,
    summary="Readiness check",
    responses={503: {"model": HealthReport, "description": "A dependency is down"}},
)
async def check_health(
    request: Request,
    response: Response,
    session: DbSession,
    checks: Annotated[dict[str, Check], Depends(get_health_checks)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthReport:
    """Readiness: Postgres (+ pgvector), Redis and object storage. Anyone can call it.
    Returns each check's result; 503 with the same body when one of them fails. `worker`
    says when the background worker last beat (every 3 s) and whether it is silent (longer
    than the setting `ops_worker_silent_after_seconds`); it never changes the status."""
    report = await run_checks(checks, limit_s=settings.health_check_timeout_seconds)
    report.worker = await worker_report(
        getattr(request.app.state, "redis", None),
        partial(silent_after, session),
        settings.health_check_timeout_seconds,
    )
    if report.status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return report


class LiveOut(BaseModel):
    status: str = Field(description='always "ok"', examples=["ok"])


@router.get("/health/live", response_model=LiveOut, summary="Liveness check")
async def check_liveness() -> dict[str, str]:
    """Liveness: the process is up. Checks nothing else. Anyone can call it."""
    return {"status": "ok"}
