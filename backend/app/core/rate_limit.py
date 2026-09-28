from redis.asyncio import Redis

from app.core.errors import AppError


class RateLimitedError(AppError):
    status_code = 429
    code = "rate_limited"


async def hit(redis: Redis, key: str, limit: int, window_seconds: int) -> None:
    """Fixed-window counter. Raises once `limit` is exceeded within the window."""
    full = f"rl:{key}:{window_seconds}"
    count = await redis.incr(full)
    if count == 1:
        await redis.expire(full, window_seconds)
    if count > limit:
        raise RateLimitedError("too many requests, try again later")
