from redis.asyncio import Redis

from app.core.errors import AppError


class RateLimitedError(AppError):
    status_code = 429
    code = "rate_limited"


async def hit(redis: Redis, key: str, limit: int, window_seconds: int) -> None:
    """Fixed-window counter. Raises once `limit` is exceeded within the window."""
    full = f"rl:{key}:{window_seconds}"
    # One round trip, atomic: the counter can never be left without an expiry.
    async with redis.pipeline(transaction=True) as pipe:
        pipe.incr(full)
        pipe.expire(full, window_seconds, nx=True)
        count, _ = await pipe.execute()
    if count > limit:
        raise RateLimitedError("too many requests, try again later")
