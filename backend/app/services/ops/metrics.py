import time
from dataclasses import dataclass
from datetime import UTC, datetime

from redis.asyncio import Redis

BUCKETS_MS: tuple[int, ...] = (
    5,
    10,
    25,
    50,
    75,
    100,
    150,
    250,
    400,
    600,
    1000,
    2000,
    5000,
    10000,
    30000,
)
KEEP_SECONDS = 24 * 3600 + 120
PREFIX = "ops:m:"
BEAT_KEY = "ops:worker:beat"
UNMATCHED = "unmatched"
MAX_WINDOW_MINUTES = 24 * 60


def minute_of(ts: float) -> int:
    return int(ts // 60)


def bucket_index(ms: float) -> int:
    for i, bound in enumerate(BUCKETS_MS):
        if ms <= bound:
            return i
    return len(BUCKETS_MS)


def quantile(hist: list[int], q: float) -> int | None:
    total = sum(hist)
    if not total:
        return None
    rank = q * total
    seen = 0
    for i, n in enumerate(hist):
        seen += n
        if seen >= rank:
            return BUCKETS_MS[i] if i < len(BUCKETS_MS) else None
    return None


async def record(
    redis: Redis, route: str, status: int, ms: float, now: float | None = None
) -> None:
    key = f"{PREFIX}{minute_of(now if now is not None else time.time())}"
    async with redis.pipeline(transaction=False) as pipe:
        pipe.hincrby(key, f"{route}|n", 1)
        if status >= 500:
            pipe.hincrby(key, f"{route}|e", 1)
        pipe.hincrby(key, f"{route}|b{bucket_index(ms)}", 1)
        pipe.expire(key, KEEP_SECONDS, nx=True)
        await pipe.execute()


@dataclass
class MinuteCount:
    at: datetime
    count: int
    errors_5xx: int


@dataclass
class RouteStats:
    route: str
    count: int
    errors_5xx: int
    p50_ms: int | None
    p95_ms: int | None


@dataclass
class Traffic:
    window_minutes: int
    total: int
    errors_5xx: int
    per_minute: list[MinuteCount]
    routes: list[RouteStats]
    p50_ms: int | None
    p95_ms: int | None


def _text(value: str | bytes) -> str:
    return value.decode() if isinstance(value, bytes) else value


async def read(redis: Redis, minutes: int, top: int, now: float | None = None) -> Traffic:
    minutes = max(1, min(minutes, MAX_WINDOW_MINUTES))
    end = minute_of(now if now is not None else time.time())
    stamps = list(range(end - minutes + 1, end + 1))
    async with redis.pipeline(transaction=False) as pipe:
        for m in stamps:
            pipe.hgetall(f"{PREFIX}{m}")
        rows = await pipe.execute()
    width = len(BUCKETS_MS) + 1
    counts: dict[str, int] = {}
    errors: dict[str, int] = {}
    hists: dict[str, list[int]] = {}
    per_minute = []
    for stamp, row in zip(stamps, rows, strict=True):
        n_minute = e_minute = 0
        for raw_field, raw_value in (row or {}).items():
            route, _, part = _text(raw_field).rpartition("|")
            value = int(raw_value)
            if part == "n":
                counts[route] = counts.get(route, 0) + value
                n_minute += value
            elif part == "e":
                errors[route] = errors.get(route, 0) + value
                e_minute += value
            elif part.startswith("b") and part[1:].isdigit() and int(part[1:]) < width:
                hist = hists.setdefault(route, [0] * width)
                hist[int(part[1:])] += value
        per_minute.append(MinuteCount(datetime.fromtimestamp(stamp * 60, UTC), n_minute, e_minute))
    routes = [
        RouteStats(
            route,
            n,
            errors.get(route, 0),
            quantile(hists.get(route, []), 0.5),
            quantile(hists.get(route, []), 0.95),
        )
        for route, n in counts.items()
    ]
    routes.sort(key=lambda r: (-r.errors_5xx, -r.count, r.route))
    overall = [sum(col) for col in zip(*hists.values(), strict=True)] if hists else []
    return Traffic(
        window_minutes=minutes,
        total=sum(counts.values()),
        errors_5xx=sum(errors.values()),
        per_minute=per_minute,
        routes=routes[: max(top, 0)],
        p50_ms=quantile(overall, 0.5),
        p95_ms=quantile(overall, 0.95),
    )


async def beat(redis: Redis, now: float | None = None) -> None:
    await redis.set(BEAT_KEY, f"{now if now is not None else time.time():.3f}", ex=KEEP_SECONDS)


@dataclass
class WorkerState:
    last_seen_at: datetime | None
    seconds_ago: int | None
    silent: bool
    silent_after_seconds: int


async def worker_state(redis: Redis, silent_after: int, now: float | None = None) -> WorkerState:
    raw = await redis.get(BEAT_KEY)
    if raw is None:
        return WorkerState(None, None, True, silent_after)
    seen = float(_text(raw))
    ago = max(0, int((now if now is not None else time.time()) - seen))
    return WorkerState(datetime.fromtimestamp(seen, UTC), ago, ago > silent_after, silent_after)
