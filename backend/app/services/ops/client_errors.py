import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.rate_limit import hit
from app.models.system import ClientError
from app.services.settings import get_setting

MESSAGE_MAX = 500
STACK_MAX = 2000
STACK_LINES = 8
ROUTE_MAX = 200
RATE_WINDOW_SECONDS = 3600

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_TOKEN = re.compile(r"eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*")
_QUERY = re.compile(r"[?#][^\s'\"()<>]*")
_NUMBER = re.compile(r"\+?\d(?:[\d .\-]{4,}\d)")
_ROUTE_CHARS = re.compile(r"[^A-Za-z0-9/_\-:\[\].]")
_DIGITS = re.compile(r"\d")


def _number(match: re.Match) -> str:
    digits = len(_DIGITS.findall(match.group(0)))
    return "[number]" if digits >= 6 else match.group(0)


def scrub(text: str | None, limit: int) -> str | None:
    if text is None:
        return None
    out = _TOKEN.sub("[token]", text)
    out = _EMAIL.sub("[email]", out)
    out = _QUERY.sub("?[query]", out)
    out = _NUMBER.sub(_number, out)
    out = "".join(ch for ch in out if ch == "\n" or ch >= " ")
    return out[:limit].strip() or None


def scrub_stack(stack: str | None) -> str | None:
    if not stack:
        return None
    lines = [line.rstrip() for line in stack.splitlines() if line.strip()][:STACK_LINES]
    return scrub("\n".join(lines), STACK_MAX)


def scrub_route(route: str | None) -> str | None:
    if not route:
        return None
    path = _QUERY.sub("", route.strip())
    path = _ROUTE_CHARS.sub("", path)
    parts = [
        ":id" if len(_DIGITS.findall(seg)) >= 4 or len(seg) > 40 else seg for seg in path.split("/")
    ]
    cleaned = "/".join(parts)[:ROUTE_MAX]
    return cleaned if cleaned.startswith("/") else f"/{cleaned}" if cleaned else None


@dataclass
class ClientErrorIn:
    source: str
    context: str
    message: str
    stack: str | None = None
    route: str | None = None
    build: str | None = None
    request_id: str | None = None


def _ip_key(crypto: IdentifierCrypto, ip: str | None) -> str:
    return crypto.hmac("ip", ip).hex()[:32] if ip else "unknown"


async def record(
    session: AsyncSession,
    redis: Redis,
    crypto: IdentifierCrypto,
    ip: str | None,
    data: ClientErrorIn,
) -> ClientError:
    limit = int(await get_setting(session, "ops_client_errors_per_ip_per_hour"))
    await hit(redis, f"client-errors:{_ip_key(crypto, ip)}", limit, RATE_WINDOW_SECONDS)
    row = ClientError(
        source=data.source,
        context=data.context,
        message=scrub(data.message, MESSAGE_MAX) or "(empty)",
        stack=scrub_stack(data.stack),
        route=scrub_route(data.route),
        build=scrub(data.build, 64),
        request_id=data.request_id,
    )
    session.add(row)
    await session.flush()
    return row


async def recent(session: AsyncSession, limit: int) -> list[ClientError]:
    return list(
        await session.scalars(
            select(ClientError).order_by(ClientError.created_at.desc()).limit(max(limit, 0))
        )
    )


async def count_since(session: AsyncSession, since: datetime) -> int:
    return int(
        await session.scalar(
            select(func.count()).select_from(ClientError).where(ClientError.created_at >= since)
        )
        or 0
    )


async def prune(session: AsyncSession, now: datetime | None = None) -> int:
    keep = int(await get_setting(session, "ops_client_errors_keep_days"))
    before = (now or datetime.now(UTC)) - timedelta(days=keep)
    result = await session.execute(delete(ClientError).where(ClientError.created_at < before))
    return int(result.rowcount or 0)
