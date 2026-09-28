from functools import partial
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.config import Settings, get_settings
from app.db import engine
from app.services.health import (
    Check,
    HealthReport,
    check_postgres,
    check_redis,
    check_storage,
    run_checks,
)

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


@router.get("/health", response_model=HealthReport)
async def health(
    response: Response,
    checks: Annotated[dict[str, Check], Depends(get_health_checks)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthReport:
    """Readiness: Postgres (+ pgvector), Redis and object storage."""
    report = await run_checks(checks, limit_s=settings.health_check_timeout_seconds)
    if report.status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return report


@router.get("/health/live")
async def live() -> dict[str, str]:
    """Liveness: the process is up. Checks nothing else."""
    return {"status": "ok"}
