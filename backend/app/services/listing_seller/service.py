import asyncio
import json
import logging
import math
import re
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.rate_limit import RateLimitedError, hit
from app.models.identity import Profile
from app.services.identity.normalize import NormalizationError
from app.services.identity.profile_url import PLATFORM_HOSTS, ParsedProfile, parse_profile_url
from app.services.identity.service import IdentityService
from app.services.listing_seller.extract import seller_on_page
from app.services.settings import get_setting

log = logging.getLogger(__name__)

ROBOTS_AGENT = "TrustLinkTN"
USER_AGENT = "Mozilla/5.0 (compatible; TrustLinkTN/1.0; +https://trustlink.tn/how-we-verify)"
MAX_BYTES = 3_000_000
MAX_ROBOTS_BYTES = 500_000
MAX_HOPS = 4
_REDIRECTS = {301, 302, 303, 307, 308}
_LOGIN = re.compile(r"/(login|checkpoint|challenge|signin)", re.I)
_UNREADABLE = "\x00unreadable"
_DISALLOW_ALL = "User-agent: *\nDisallow: /\n"
_CACHE = "listing_seller:v1:"

REASONS = ("short_link", "not_allowed", "not_read", "seller_hidden", "no_shop", "gone")


@dataclass(frozen=True)
class HttpPage:
    status: int
    url: str
    location: str | None = None
    text: str = ""


HttpGet = Callable[[str], Awaitable[HttpPage]]


async def http_get(url: str) -> HttpPage:
    headers = {"User-Agent": USER_AGENT, "Accept-Language": "fr-TN,fr;q=0.9,ar;q=0.8,en;q=0.6"}
    async with (
        httpx.AsyncClient(follow_redirects=False, timeout=10.0, headers=headers) as client,
        client.stream("GET", url) as response,
    ):
        body = bytearray()
        async for chunk in response.aiter_bytes():
            body += chunk
            if len(body) >= MAX_BYTES:
                break
        text = bytes(body[:MAX_BYTES]).decode(response.encoding or "utf-8", errors="replace")
        location = response.headers.get("location")
        return HttpPage(response.status_code, str(response.url), location, text)


_get: HttpGet = http_get


def use_http_get(get: HttpGet | None) -> None:
    global _get
    _get = get or http_get


@dataclass(frozen=True)
class SellerFound:
    platform: str
    listing_url: str
    seller_url: str
    seller_name: str | None
    found_at: datetime

    @property
    def seller(self) -> ParsedProfile:
        parsed = parse_profile_url(self.seller_url)
        assert isinstance(parsed, ParsedProfile)
        return parsed


@dataclass(frozen=True)
class Resolution:
    reason: str | None = None
    found: SellerFound | None = None

    def dump(self) -> str:
        found = asdict(self.found) if self.found else None
        if found:
            found["found_at"] = self.found.found_at.isoformat()  # type: ignore[union-attr]
        return json.dumps({"reason": self.reason, "found": found})

    @classmethod
    def load(cls, raw: str) -> "Resolution | None":
        try:
            data = json.loads(raw)
            found = data.get("found")
            if found:
                found["found_at"] = datetime.fromisoformat(found["found_at"])
                return cls(found=SellerFound(**found))
            return cls(reason=data["reason"]) if data.get("reason") in REASONS else None
        except (ValueError, TypeError, KeyError):
            return None


def _host(url: str) -> str:
    host = urlsplit(url).netloc.lower().split(":")[0]
    return host[4:] if host.startswith("www.") else host


def start_url(parsed: ParsedProfile) -> str:
    if parsed.platform == "tayara" and parsed.listing_id:
        return f"https://www.tayara.tn/item/{parsed.listing_id}/"
    return parsed.url


def _own_page(url: str, platform: str) -> ParsedProfile | None:
    try:
        parsed = parse_profile_url(url)
    except NormalizationError:
        return None
    if (
        not isinstance(parsed, ParsedProfile)
        or parsed.platform != platform
        or parsed.needs_resolution
    ):
        return None
    return parsed


class _CapReached(Exception):
    pass


@dataclass(frozen=True)
class _Limits:
    budget: float
    reads_per_hour: int
    cache_ttl: int
    retry_ttl: int
    robots_ttl: int


class ListingSellerService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis,
        crypto: IdentifierCrypto,
        get: HttpGet | None = None,
    ):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self._get_override = get
        self._limits = _Limits(4.0, 60, 86_400, 1800, 86_400)

    @property
    def get(self) -> HttpGet:
        return self._get_override or _get

    async def resolve(self, parsed: ParsedProfile) -> Resolution:
        platforms = await get_setting(self.s, "listing_seller_platforms")
        if parsed.platform not in (platforms or ()) or parsed.platform not in PLATFORM_HOSTS:
            return Resolution("short_link")
        key = _CACHE + self.crypto.hmac("profile", parsed.key).hex()[:32]
        if (cached := await self._cached(key)) is not None:
            return cached
        self._limits = limits = await self._read_limits()
        budget = limits.budget
        lock = f"{key}:lock"
        if not await self.redis.set(lock, "1", nx=True, ex=math.ceil(budget) + 1):
            return await self._wait_for(key, budget)
        try:
            try:
                async with asyncio.timeout(budget):
                    outcome = await self._read(parsed)
            except (TimeoutError, _CapReached):
                outcome = Resolution("not_read")
            except Exception:
                log.warning("listing read failed: %s", start_url(parsed), exc_info=True)
                outcome = Resolution("not_read")
            await self._keep(key, outcome)
            return outcome
        finally:
            await self.redis.delete(lock)

    async def suggest_edge(self, listing_identifier_id: uuid.UUID, found: SellerFound) -> uuid.UUID:
        identity = IdentityService(self.s, self.crypto)
        seller, _ = await identity.add("profile", found.seller_url, source="listing_seller")
        if seller.id != listing_identifier_id:
            listing = await self.s.scalar(
                select(Profile.id).where(Profile.identifier_id == listing_identifier_id)
            )
            await identity.add_edge(
                listing_identifier_id,
                seller.id,
                "same_listing",
                source_type="listing_page",
                source_id=str(listing) if listing else None,
            )
        return seller.id

    async def _read_limits(self) -> _Limits:
        async def number(key: str) -> int:
            return int(await get_setting(self.s, key))

        return _Limits(
            budget=max(0.5, await number("listing_seller_timeout_ms") / 1000),
            reads_per_hour=await number("listing_seller_reads_per_hour"),
            cache_ttl=await number("listing_seller_cache_hours") * 3600,
            retry_ttl=await number("listing_seller_retry_minutes") * 60,
            robots_ttl=await number("listing_seller_robots_hours") * 3600,
        )

    async def _cached(self, key: str) -> Resolution | None:
        raw = await self.redis.get(key)
        return Resolution.load(raw) if raw else None

    async def _keep(self, key: str, outcome: Resolution) -> None:
        limits = self._limits
        ttl = limits.retry_ttl if outcome.reason == "not_read" else limits.cache_ttl
        if ttl > 0:
            await self.redis.set(key, outcome.dump(), ex=ttl)

    async def _wait_for(self, key: str, budget: float) -> Resolution:
        loop = asyncio.get_running_loop()
        until = loop.time() + budget
        while loop.time() < until:
            await asyncio.sleep(0.2)
            if (cached := await self._cached(key)) is not None:
                return cached
        return Resolution("not_read")

    async def _read(self, parsed: ParsedProfile) -> Resolution:
        hosts = PLATFORM_HOSTS[parsed.platform]
        listing_url = url = start_url(parsed)
        page: HttpPage | None = None
        for _ in range(MAX_HOPS + 1):
            if urlsplit(url).scheme != "https" or _host(url) not in hosts:
                return Resolution("not_read")
            allowed = await self._robots_allow(url, hosts)
            if allowed is None:
                return Resolution("not_read")
            if not allowed:
                return Resolution("not_allowed")
            await self._count(parsed.platform)
            page = await self.get(url)
            if page.status in _REDIRECTS and page.location:
                url = urljoin(url, page.location)
                if own := _own_page(url, parsed.platform):
                    return self._found(parsed, listing_url, own.url, None)
                continue
            break
        else:
            return Resolution("not_read")
        assert page is not None
        if page.status in (404, 410):
            return Resolution("gone")
        if page.status >= 300:
            return Resolution("not_read")
        final = page.url or url
        if _LOGIN.search(urlsplit(final).path):
            return Resolution("seller_hidden")
        seller = seller_on_page(parsed.platform, page.text, parsed.listing_id)
        if seller.state == "no_shop":
            return Resolution("no_shop")
        own = _own_page(seller.seller_url, parsed.platform) if seller.seller_url else None
        if seller.state == "found" and own is not None:
            return self._found(parsed, listing_url, own.url, seller.name)
        return Resolution("seller_hidden")

    @staticmethod
    def _found(parsed: ParsedProfile, listing_url: str, seller_url: str, name: str | None):
        return Resolution(
            found=SellerFound(parsed.platform, listing_url, seller_url, name, datetime.now(UTC))
        )

    async def _count(self, platform: str) -> None:
        limit = self._limits.reads_per_hour
        try:
            await hit(self.redis, f"listing_seller:reads:{platform}", limit, 3600)
        except RateLimitedError as exc:
            raise _CapReached from exc

    async def _robots_allow(self, url: str, hosts: frozenset[str]) -> bool | None:
        parts = urlsplit(url)
        host = parts.netloc.lower()
        key = f"{_CACHE}robots:{host}"
        text = await self.redis.get(key)
        if text is None:
            text = await self._read_robots(f"https://{host}/robots.txt", hosts)
            limits = self._limits
            ttl = limits.retry_ttl if text == _UNREADABLE else limits.robots_ttl
            if ttl > 0:
                await self.redis.set(key, text, ex=ttl)
        if text == _UNREADABLE:
            return None
        robots = RobotFileParser()
        robots.parse(text.splitlines())
        return robots.can_fetch(ROBOTS_AGENT, url)

    async def _read_robots(self, url: str, hosts: frozenset[str]) -> str:
        try:
            page = await self.get(url)
            if page.status in _REDIRECTS and page.location:
                target = urlsplit(urljoin(url, page.location))
                if target.scheme != "https" or _host(target.geturl()) not in hosts:
                    return _UNREADABLE
                page = await self.get(f"https://{target.netloc.lower()}/robots.txt")
        except Exception:
            log.info("robots.txt not read: %s", url, exc_info=True)
            return _UNREADABLE
        if page.status == 200:
            text = page.text[:MAX_ROBOTS_BYTES]
            return _UNREADABLE if text.lstrip()[:1] == "<" else text
        if page.status in (404, 410):
            return ""
        if 400 <= page.status < 500:
            return _DISALLOW_ALL
        return _UNREADABLE
