"""Marketplace listing link -> the seller's own page (services/listing_seller, Vérifier).

No network: recorded pages (tests/fixtures/listings) behind a fake reader, robots.txt as the
platforms publish it (Facebook's disallows every agent it does not name; Tayara's allows all).
"""

import asyncio
import threading
import time
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.models.identity import IdentifierEdge, Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.system import Lookup, Setting
from app.services.identity.profile_url import parse_profile_url
from app.services.identity.service import IdentityService
from app.services.listing_seller import service as listing_service
from app.services.listing_seller.service import HttpPage, ListingSellerService, http_get
from app.services.ownership import new_code

PAGES = Path(__file__).parents[1] / "fixtures" / "listings"
SHOP_ID = "3f2a9c1e-7b4d-4e8a-9c21-5d6e7f8a9b0c"
SHOP_URL = f"https://www.tayara.tn/shop/{SHOP_ID}/"
TAYARA_LISTING = (
    "https://www.tayara.tn/item/maison-et-jardin/tunis/la-marsa/"
    "table-basse-en-bois-massif/66f1a2b3c4d5e6f708192a3b/"
)
TAYARA_PAGE = "https://www.tayara.tn/item/66f1a2b3c4d5e6f708192a3b/"
TAYARA_PRIVATE = "https://www.tayara.tn/item/66f1a2b3c4d5e6f708192b77/"
TAYARA_ROBOTS = "https://www.tayara.tn/robots.txt"
FB_LISTING = "https://www.facebook.com/marketplace/item/1234567890123456/?ref=search"
FB_PAGE = "https://www.facebook.com/marketplace/item/1234567890123456/"
FB_HIDDEN = "https://www.facebook.com/marketplace/item/6543210987654321/"
FB_ROBOTS = "https://www.facebook.com/robots.txt"
FB_SELLER = "https://www.facebook.com/profile.php?id=100071234567890"
# Facebook's robots.txt, shortened: named crawlers only, then "User-agent: *  Disallow: /".
FACEBOOK_ROBOTS = (
    "# Notice: Collection of data on Facebook through automated means is prohibited\n"
    "User-agent: Googlebot\nDisallow: /ajax/\n\nUser-agent: *\nDisallow: /\n"
)
OPEN_ROBOTS = "User-agent: *\nAllow: /\n"


def recorded(name: str, url: str, status: int = 200) -> HttpPage:
    return HttpPage(status, url, None, (PAGES / name).read_text(encoding="utf-8"))


class Web:
    """The fake reader: url -> a recorded page (or an exception, or a slow answer)."""

    def __init__(self, pages: dict):
        self.pages = pages
        self.calls: list[str] = []

    async def get(self, url: str) -> HttpPage:
        self.calls.append(url)
        item = self.pages.get(url)
        if isinstance(item, Exception):
            raise item
        if callable(item):
            return await item(url)
        return item or HttpPage(404, url)


def tayara_web(**extra) -> Web:
    return Web(
        {
            TAYARA_ROBOTS: HttpPage(200, TAYARA_ROBOTS, None, OPEN_ROBOTS),
            TAYARA_PAGE: recorded("tayara_shop.html", TAYARA_PAGE),
            TAYARA_PRIVATE: recorded("tayara_private.html", TAYARA_PRIVATE),
            **extra,
        }
    )


def facebook_web(robots: str = FACEBOOK_ROBOTS, **extra) -> Web:
    return Web(
        {
            FB_ROBOTS: HttpPage(200, FB_ROBOTS, None, robots),
            FB_PAGE: recorded("facebook_seller.html", FB_PAGE),
            FB_HIDDEN: recorded("facebook_hidden.html", FB_HIDDEN),
            **extra,
        }
    )


def listings(session, redis, web: Web) -> ListingSellerService:
    return ListingSellerService(session, redis, get_crypto(), get=web.get)


def parsed(url: str):
    return parse_profile_url(url)


# ---------- the reader ----------


async def test_tayara_listing_names_its_shop_and_is_read_once(session, redis):
    web = tayara_web()
    svc = listings(session, redis, web)
    found = (await svc.resolve(parsed(TAYARA_LISTING))).found
    assert found is not None
    assert (found.seller_url, found.seller_name) == (SHOP_URL.rstrip("/"), "Maison Yasmine Déco")
    assert found.listing_url == TAYARA_PAGE  # opened by its id alone
    assert web.calls == [TAYARA_ROBOTS, TAYARA_PAGE]
    again = await svc.resolve(parsed(TAYARA_PAGE))  # same listing, another form of its link
    assert again.found == found and web.calls == [TAYARA_ROBOTS, TAYARA_PAGE]  # the cache


async def test_tayara_private_seller_is_no_shop(session, redis):
    web = tayara_web()
    assert (await listings(session, redis, web).resolve(parsed(TAYARA_PRIVATE))).reason == "no_shop"


async def test_facebook_robots_forbid_reading_its_listings(session, redis):
    web = facebook_web()
    resolution = await listings(session, redis, web).resolve(parsed(FB_LISTING))
    assert (resolution.reason, resolution.found) == ("not_allowed", None)
    assert web.calls == [FB_ROBOTS]  # the listing page itself is never opened


async def test_facebook_listing_where_robots_allow(session, redis):
    # What happens if Facebook ever allowed it: the seller its public view shows, or none.
    web = facebook_web(robots=OPEN_ROBOTS)
    svc = listings(session, redis, web)
    found = (await svc.resolve(parsed(FB_LISTING))).found
    assert found is not None and found.seller_url == FB_SELLER and found.seller_name is None
    assert (await svc.resolve(parsed(FB_HIDDEN))).reason == "seller_hidden"


async def test_login_wall_is_seller_hidden(session, redis):
    login = "https://www.facebook.com/login/?next=x"
    web = facebook_web(
        robots=OPEN_ROBOTS,
        **{
            FB_PAGE: HttpPage(302, FB_PAGE, login),
            login: HttpPage(200, login, None, "<html>Connectez-vous</html>"),
        },
    )
    assert (await listings(session, redis, web).resolve(parsed(FB_LISTING))).reason == (
        "seller_hidden"
    )


async def test_share_link_that_opens_the_seller_page(session, redis):
    share = "https://www.facebook.com/share/1AbCdEf/"
    web = facebook_web(
        robots=OPEN_ROBOTS,
        **{share: HttpPage(302, share, "https://www.facebook.com/chic.store.tn")},
    )
    found = (await listings(session, redis, web).resolve(parsed(share))).found
    assert found is not None and found.seller_url == "https://www.facebook.com/chic.store.tn"
    # Never opened: its address names the account.
    assert "https://www.facebook.com/chic.store.tn" not in web.calls


async def test_redirect_off_the_platform_is_never_followed(session, redis):
    share = "https://www.facebook.com/share/1AbCdEf/"
    web = facebook_web(
        robots=OPEN_ROBOTS, **{share: HttpPage(302, share, "https://evil.example/store")}
    )
    assert (await listings(session, redis, web).resolve(parsed(share))).reason == "not_read"
    assert not any("evil.example" in url for url in web.calls)


async def test_failed_read_answers_not_read_and_is_retried_later(session, redis):
    web = tayara_web(**{TAYARA_PAGE: httpx.ConnectError("down")})
    svc = listings(session, redis, web)
    assert (await svc.resolve(parsed(TAYARA_PAGE))).reason == "not_read"
    keys = [k async for k in redis.scan_iter("listing_seller:v1:*") if "robots" not in k]
    ttl = await redis.ttl(keys[0])
    assert 0 < ttl <= 30 * 60  # listing_seller_retry_minutes, not a whole day


async def test_short_host_follows_the_platforms_robots(session, redis):
    # fb.me sends its robots.txt to Facebook (a web page there): Facebook's robots.txt applies.
    short = "https://fb.me/3xk9Qz"
    web = facebook_web(
        **{
            "https://fb.me/robots.txt": HttpPage(
                302, "https://fb.me/robots.txt", "https://www.facebook.com/robotstxt"
            ),
        }
    )
    resolution = await listings(session, redis, web).resolve(parsed(short))
    assert resolution.reason == "not_allowed"
    assert web.calls == ["https://fb.me/robots.txt", FB_ROBOTS]  # the link itself: never opened


async def test_web_page_instead_of_robots_opens_nothing(session, redis):
    page = HttpPage(200, TAYARA_ROBOTS, None, "<!DOCTYPE html><html>Accueil</html>")
    web = tayara_web(**{TAYARA_ROBOTS: page})
    assert (await listings(session, redis, web).resolve(parsed(TAYARA_PAGE))).reason == "not_read"
    assert TAYARA_PAGE not in web.calls


async def test_unreadable_robots_opens_nothing(session, redis):
    web = tayara_web(**{TAYARA_ROBOTS: HttpPage(503, TAYARA_ROBOTS)})
    assert (await listings(session, redis, web).resolve(parsed(TAYARA_PAGE))).reason == "not_read"
    assert web.calls == [TAYARA_ROBOTS]


async def test_missing_robots_allows(session, redis):
    web = tayara_web(**{TAYARA_ROBOTS: HttpPage(404, TAYARA_ROBOTS)})
    assert (await listings(session, redis, web).resolve(parsed(TAYARA_PAGE))).found is not None


async def test_gone_listing(session, redis):
    web = tayara_web(**{TAYARA_PAGE: HttpPage(404, TAYARA_PAGE)})
    assert (await listings(session, redis, web).resolve(parsed(TAYARA_PAGE))).reason == "gone"


async def test_slow_page_never_holds_the_lookup(session, redis):
    async def slow(url: str) -> HttpPage:
        await asyncio.sleep(5)
        return recorded("tayara_shop.html", url)

    session.add(Setting(key="listing_seller_timeout_ms", value=500))
    await session.commit()
    web = tayara_web(**{TAYARA_PAGE: slow})
    started = time.monotonic()
    assert (await listings(session, redis, web).resolve(parsed(TAYARA_PAGE))).reason == "not_read"
    assert time.monotonic() - started < 2


async def test_hourly_cap_keeps_reads_minimal(session, redis):
    session.add(Setting(key="listing_seller_reads_per_hour", value=1))
    await session.commit()
    web = tayara_web()
    svc = listings(session, redis, web)
    assert (await svc.resolve(parsed(TAYARA_PAGE))).found is not None
    assert (await svc.resolve(parsed(TAYARA_PRIVATE))).reason == "not_read"
    assert TAYARA_PRIVATE not in web.calls


async def test_one_read_per_listing_at_a_time(session, engine, redis):
    gate, reading = asyncio.Event(), asyncio.Event()

    async def held(url: str) -> HttpPage:
        reading.set()
        await gate.wait()
        return recorded("tayara_shop.html", url)

    web = tayara_web(**{TAYARA_PAGE: held})
    first = asyncio.create_task(listings(session, redis, web).resolve(parsed(TAYARA_PAGE)))
    await asyncio.wait_for(reading.wait(), 5)
    async with AsyncSession(engine) as other:  # another request, its own session
        second = asyncio.create_task(listings(other, redis, web).resolve(parsed(TAYARA_LISTING)))
        await asyncio.sleep(0.3)
        gate.set()
        a, b = await first, await second
    assert a.found is not None and b.found == a.found
    assert web.calls.count(TAYARA_PAGE) == 1  # the second waited for the first one's answer


async def test_other_platforms_short_links_are_not_read(session, redis):
    web = Web({})
    resolution = await listings(session, redis, web).resolve(parsed("https://vm.tiktok.com/ZMabc/"))
    assert resolution.reason == "short_link" and web.calls == []


async def test_real_reader_returns_redirects_unfollowed_and_cuts_big_pages(monkeypatch):
    class Pages(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.path == "/moved":
                self.send_response(302)
                self.send_header("Location", "/item")
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"<html>" + b"x" * 5000 + b"</html>")

    server = ThreadingHTTPServer(("127.0.0.1", 0), Pages)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    monkeypatch.setattr(listing_service, "MAX_BYTES", 1000)
    try:
        moved = await http_get(f"{base}/moved")
        assert (moved.status, moved.location) == (302, "/item")
        page = await http_get(f"{base}/item")
        assert page.status == 200 and len(page.text) == 1000
    finally:
        server.shutdown()


# ---------- the lookup ----------


@pytest.fixture
def web():
    """The recorded web of both platforms, plugged into every lookup of the test."""
    pages = tayara_web()
    pages.pages.update(facebook_web().pages)
    listing_service.use_http_get(pages.get)
    return pages


async def verified_shop(session, user_id) -> Profile:
    """The Tayara shop of the recorded listing, with a verified owner (something public)."""
    ident, _ = await IdentityService(session, get_crypto()).add("profile", SHOP_URL)
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    now = datetime.now(UTC)
    challenge = OwnershipChallenge(
        user_id=user_id,
        profile_id=profile.id,
        code=new_code(),
        status="verified",
        method="screenshot",
        expires_at=now,
    )
    session.add(challenge)
    await session.flush()
    session.add(
        OwnershipPeriod(
            profile_id=profile.id,
            user_id=user_id,
            challenge_id=challenge.id,
            started_at=now - timedelta(days=30),
            valid_until=now + timedelta(days=60),
        )
    )
    await session.commit()
    return profile


async def lookup(api, url: str) -> dict:
    r = await api.post("/api/v1/lookup/store", json={"url": url})
    assert r.status_code == 200, r.text
    return r.json()


async def test_listing_answers_with_the_sellers_report(api, signup, session, web):
    _, owner = await signup("98765432")
    shop = await verified_shop(session, owner)
    body = await lookup(api, TAYARA_LISTING)
    seller = await lookup(api, SHOP_URL)
    resolved = body.pop("resolved_from")
    assert resolved["seller_url"] == SHOP_URL.rstrip("/")
    assert resolved["seller_name"] == "Maison Yasmine Déco"
    assert (resolved["platform"], resolved["listing_url"]) == ("tayara", TAYARA_PAGE)
    assert resolved["found_at"]
    # The same facts as pasting the seller's own link.
    assert seller.pop("resolved_from") is None
    assert body == seller
    assert body["store"]["owner_verified"] is True and body["store"]["profile_id"] == str(shop.id)
    assert body["link_unresolved"] is False and body["unresolved"] is None
    # Logged as what was pasted, answered by the seller's record.
    logged = (await session.scalars(select(Lookup).order_by(Lookup.created_at))).all()
    crypto = get_crypto()
    assert logged[0].query_hmac == crypto.hmac("profile", parsed(TAYARA_LISTING).key)
    assert logged[0].result_cluster_id == logged[1].result_cluster_id is not None


async def test_listing_of_an_unknown_shop_records_nothing(api, session, web):
    body = await lookup(api, TAYARA_LISTING)
    assert body["resolved_from"]["seller_url"] == SHOP_URL.rstrip("/")
    assert body["store"]["profile_id"] is None and body["claims_by_buyers"]["tier"] == "no_reports"
    assert await IdentityService(session, get_crypto()).find("profile", SHOP_URL) is None
    assert await IdentityService(session, get_crypto()).find("profile", TAYARA_LISTING) is None


async def test_facebook_listing_stays_unresolved_and_says_why(api, web):
    body = await lookup(api, FB_LISTING)
    assert body["link_unresolved"] is True and body["resolved_from"] is None
    assert body["unresolved"] == {"reason": "not_allowed", "platform": "facebook", "listing": True}
    assert FB_PAGE not in web.calls


async def test_offline_lookup_never_fails(api):
    # The default test reader fails like a network error: the lookup still answers.
    body = await lookup(api, TAYARA_LISTING)
    assert body["link_unresolved"] is True
    assert body["unresolved"] == {"reason": "not_read", "platform": "tayara", "listing": True}


async def test_known_listing_suggests_its_seller_never_confirms(api, session, web):
    identity = IdentityService(session, get_crypto())
    listing, _ = await identity.add("profile", TAYARA_LISTING)  # a claim named the listing
    await session.commit()
    body = await lookup(api, TAYARA_LISTING)
    assert body["resolved_from"]["seller_url"] == SHOP_URL.rstrip("/")
    seller = await identity.find("profile", SHOP_URL)
    same_listing = select(IdentifierEdge).where(IdentifierEdge.reason_code == "same_listing")
    edge = await session.scalar(same_listing)
    assert edge is not None and edge.status == "suggested"
    assert {edge.identifier_a_id, edge.identifier_b_id} == {listing.id, seller.id}
    assert await identity.cluster_id_of(listing.id) != await identity.cluster_id_of(seller.id)
    await lookup(api, TAYARA_LISTING)  # again: still one suggestion
    assert len((await session.scalars(same_listing)).all()) == 1


async def test_listing_on_record_answers_for_itself(api, session, web):
    identity = IdentityService(session, get_crypto())
    listing, _ = await identity.add("profile", TAYARA_LISTING)
    phone, _ = await identity.add("phone", "22123456")
    await identity.add_edge(listing.id, phone.id, "same_claim")  # its own record here
    await session.commit()
    body = await lookup(api, TAYARA_LISTING)
    assert body["resolved_from"] is None and body["link_unresolved"] is False
    assert web.calls == []  # nothing read


async def test_scan_box_brief_follows_the_listing(api, signup, session, web):
    _, owner = await signup("98765432")
    await verified_shop(session, owner)
    r = await api.get("/api/v1/lookup/store/brief", params={"q": TAYARA_LISTING})
    assert r.status_code == 200, r.text
    brief = r.json()
    assert brief["known"] is True and brief["store"]["verified"] is True
    assert brief["resolved_from"]["seller_name"] == "Maison Yasmine Déco"
    r = await api.get("/api/v1/lookup/store/brief", params={"q": FB_LISTING})
    assert r.json()["link_unresolved"] is True
    assert r.json()["unresolved"]["reason"] == "not_allowed"
