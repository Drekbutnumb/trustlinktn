from redis.asyncio import Redis

from app.core.errors import AppError


class RateLimitedError(AppError):
    """429. `retry_after_seconds` (when known) is sent in the body and as `Retry-After`,
    so clients can show a countdown instead of "try again later"."""

    status_code = 429
    code = "rate_limited"

    def __init__(self, message: str, retry_after_seconds: int | None = None):
        super().__init__(message)
        self.retry_after_seconds = retry_after_seconds
        self.extra: dict[str, object] = (
            {"retry_after_seconds": retry_after_seconds} if retry_after_seconds is not None else {}
        )


def counter_key(key: str, window_seconds: int) -> str:
    """The Redis key of a `hit` window (deleting it resets the counter)."""
    return f"rl:{key}:{window_seconds}"


async def used(redis: Redis, key: str, window_seconds: int) -> tuple[int, int | None]:
    """How much of a `hit` window is used, without counting anything: the count so far and the
    seconds left before the window resets (None when nothing was counted yet)."""
    full = counter_key(key, window_seconds)
    raw = await redis.get(full)
    if raw is None:
        return 0, None
    ttl = int(await redis.ttl(full))
    return int(raw), ttl if ttl > 0 else None


async def hit(redis: Redis, key: str, limit: int, window_seconds: int) -> None:
    """Fixed-window counter. Raises once `limit` is exceeded within the window; the error
    carries how many seconds are left before the window resets."""
    full = counter_key(key, window_seconds)
    # One round trip, atomic: the counter can never be left without an expiry.
    async with redis.pipeline(transaction=True) as pipe:
        pipe.incr(full)
        pipe.expire(full, window_seconds, nx=True)
        count, _ = await pipe.execute()
    if count > limit:
        ttl = int(await redis.ttl(full))
        retry_after = ttl if ttl > 0 else window_seconds  # no expiry read = whole window
        raise RateLimitedError(
            f"too many requests, try again in {retry_after} s", retry_after_seconds=retry_after
        )
