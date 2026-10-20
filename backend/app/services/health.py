import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Literal

from pydantic import BaseModel
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

logger = logging.getLogger(__name__)

Check = Callable[[], Awaitable[None]]


class CheckResult(BaseModel):
    status: Literal["ok", "error"]
    latency_ms: float
    error: str | None = None


class WorkerReport(BaseModel):
    last_seen_at: datetime | None
    seconds_ago: int | None
    silent: bool
    silent_after_seconds: int


class HealthReport(BaseModel):
    status: Literal["ok", "error"]
    checks: dict[str, CheckResult]
    worker: WorkerReport | None = None


class CheckFailedError(Exception):
    pass


async def check_postgres(engine: AsyncEngine) -> None:
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
        has_vector = await conn.scalar(text("SELECT 1 FROM pg_extension WHERE extname = 'vector'"))
    if not has_vector:
        raise CheckFailedError("pgvector extension missing (run migrations)")


async def check_redis(client: Redis) -> None:
    await client.ping()


async def check_storage(s3_client, bucket: str) -> None:
    await asyncio.to_thread(s3_client.head_bucket, Bucket=bucket)


async def _run_one(name: str, check: Check, limit_s: float) -> CheckResult:
    start = time.perf_counter()
    error: str | None = None
    try:
        async with asyncio.timeout(limit_s):
            await check()
    except TimeoutError:
        error = "timeout"
    except CheckFailedError as exc:
        error = str(exc)
    except Exception as exc:
        logger.warning("health check %s failed: %r", name, exc)
        error = type(exc).__name__
    latency_ms = round((time.perf_counter() - start) * 1000, 1)
    return CheckResult(status="error" if error else "ok", latency_ms=latency_ms, error=error)


async def worker_report(
    redis: Redis | None, silent_after: Callable[[], Awaitable[int]], limit_s: float
) -> WorkerReport | None:
    if redis is None:
        return None
    from app.services.ops import metrics
    from app.services.settings import default_of

    try:
        async with asyncio.timeout(limit_s):
            try:
                after = await silent_after()
            except Exception:
                after = int(default_of("ops_worker_silent_after_seconds"))
            state = await metrics.worker_state(redis, after)
    except Exception as exc:
        logger.warning("health: worker state unreadable: %r", exc)
        return None
    return WorkerReport(
        last_seen_at=state.last_seen_at,
        seconds_ago=state.seconds_ago,
        silent=state.silent,
        silent_after_seconds=state.silent_after_seconds,
    )


async def run_checks(checks: dict[str, Check], limit_s: float) -> HealthReport:
    results = await asyncio.gather(
        *(_run_one(name, check, limit_s) for name, check in checks.items())
    )
    by_name = dict(zip(checks, results, strict=True))
    ok = all(r.status == "ok" for r in results)
    return HealthReport(status="ok" if ok else "error", checks=by_name)
