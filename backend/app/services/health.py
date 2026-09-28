import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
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
    # Short error kind only (e.g. "timeout", "OperationalError"); never raw messages,
    # which can contain hosts or credentials.
    error: str | None = None


class HealthReport(BaseModel):
    status: Literal["ok", "error"]
    checks: dict[str, CheckResult]


class CheckFailedError(Exception):
    """Raised by a check with a safe, human-readable reason."""


async def check_postgres(engine: AsyncEngine) -> None:
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
        has_vector = await conn.scalar(text("SELECT 1 FROM pg_extension WHERE extname = 'vector'"))
    if not has_vector:
        raise CheckFailedError("pgvector extension missing (run migrations)")


async def check_redis(client: Redis) -> None:
    await client.ping()


async def check_storage(s3_client, bucket: str) -> None:
    # boto3 is sync; keep it off the event loop.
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


async def run_checks(checks: dict[str, Check], limit_s: float) -> HealthReport:
    """Run all checks concurrently, each capped at `limit_s` seconds."""
    results = await asyncio.gather(
        *(_run_one(name, check, limit_s) for name, check in checks.items())
    )
    by_name = dict(zip(checks, results, strict=True))
    ok = all(r.status == "ok" for r in results)
    return HealthReport(status="ok" if ok else "error", checks=by_name)
