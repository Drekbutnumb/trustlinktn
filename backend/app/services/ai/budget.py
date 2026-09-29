"""Our own request budget per external AI provider, plus usage counters (Redis).

The free quotas must never be exceeded (a provider that answers 429 in the middle of a
demo is worse than one we skip on purpose): every request reserves one unit of the
provider's per-minute and per-day budget first (settings `ai_provider_limits`). A
provider that failed (429, 5xx, timeout, bad key) cools down for a while and is skipped.

Counters (per UTC day, kept 8 days) feed the AI dashboard: calls, errors, budget skips
per provider, cache hits and misses.

Redis problems never break an AI request: the budget then allows the call (logged).
"""

import logging
from datetime import UTC, datetime

from redis.asyncio import Redis

from app.redis_client import create_redis

logger = logging.getLogger(__name__)

STATS_TTL_SECONDS = 8 * 24 * 3600
EVENTS = ("call", "error", "skipped_budget", "cache_hit", "cache_miss")

_redis: Redis | None = None


def use_redis(redis: Redis | None) -> None:
    """Point the module at a given Redis (tests, worker). None = the default client."""
    global _redis
    _redis = redis


def get_redis() -> Redis:
    """The Redis client used when a caller doesn't pass one (created once, lazily)."""
    global _redis
    if _redis is None:
        _redis = create_redis()
    return _redis


def _text(value: object) -> str:
    return value.decode() if isinstance(value, bytes) else str(value)


def today(now: datetime | None = None) -> str:
    return (now or datetime.now(UTC)).strftime("%Y%m%d")


def _day_key(provider: str, day: str) -> str:
    return f"ai:budget:{provider}:d:{day}"


def _minute_key(provider: str, now: datetime) -> str:
    return f"ai:budget:{provider}:m:{now.strftime('%Y%m%d%H%M')}"


def _cooldown_key(provider: str) -> str:
    return f"ai:cooldown:{provider}"


def _stats_key(day: str) -> str:
    return f"ai:stats:{day}"


def as_limit(value: object) -> int | None:
    """A budget number from the setting; anything else (missing, malformed) = no limit."""
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        return None
    try:
        return int(value)
    except ValueError:
        return None


async def reserve(redis: Redis, provider: str, limits: dict | None) -> bool:
    """Counts one request for `provider` if it stays within its per-minute and per-day
    budget; otherwise counts nothing and returns False. No limits = allowed."""
    limits = limits if isinstance(limits, dict) else {}
    per_day, per_minute = as_limit(limits.get("per_day")), as_limit(limits.get("per_minute"))
    now = datetime.now(UTC)
    day_key, minute_key = _day_key(provider, today(now)), _minute_key(provider, now)
    try:
        async with redis.pipeline(transaction=True) as pipe:
            pipe.incr(day_key)
            pipe.expire(day_key, 2 * 24 * 3600, nx=True)
            pipe.incr(minute_key)
            pipe.expire(minute_key, 120, nx=True)
            day_count, _, minute_count, _ = await pipe.execute()
        over = (per_day is not None and int(day_count) > per_day) or (
            per_minute is not None and int(minute_count) > per_minute
        )
        if over:  # give the unit back: a refused request doesn't count
            async with redis.pipeline(transaction=True) as pipe:
                pipe.decr(day_key)
                pipe.decr(minute_key)
                await pipe.execute()
            return False
        return True
    except Exception as exc:
        logger.warning("ai budget unavailable (%r): allowing %s", exc, provider)
        return True


async def used_today(redis: Redis, provider: str) -> int:
    try:
        value = await redis.get(_day_key(provider, today()))
    except Exception:
        return 0
    return int(_text(value)) if value is not None else 0


async def cool_down(redis: Redis, provider: str, seconds: int) -> None:
    if seconds <= 0:
        return
    try:
        await redis.set(_cooldown_key(provider), "1", ex=int(seconds))
    except Exception as exc:
        logger.warning("ai cooldown not saved for %s: %r", provider, exc)


async def cooling_down(redis: Redis, provider: str) -> bool:
    try:
        return bool(await redis.exists(_cooldown_key(provider)))
    except Exception:
        return False


async def record(redis: Redis, event: str, provider: str | None = None) -> None:
    """Counts one usage event (see EVENTS) for today, per provider when given."""
    field = f"{event}:{provider}" if provider else event
    key = _stats_key(today())
    try:
        async with redis.pipeline(transaction=True) as pipe:
            pipe.hincrby(key, field, 1)
            pipe.expire(key, STATS_TTL_SECONDS, nx=True)
            await pipe.execute()
    except Exception as exc:
        logger.warning("ai stats not saved (%s): %r", field, exc)


async def usage(redis: Redis, day: str | None = None) -> dict[str, int]:
    """Today's counters: {"call:gemini": 3, "error:groq": 1, "cache_hit": 5, ...}."""
    try:
        raw = await redis.hgetall(_stats_key(day or today()))
    except Exception:
        return {}
    return {_text(k): int(_text(v)) for k, v in raw.items()}
