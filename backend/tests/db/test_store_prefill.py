"""STO-8 "Remplir depuis ma page": the proposal from the latest reading of a verified store's page
(real DB, storage, snapshot service and image index; the browser is a fake that returns the page).
Who may ask, what is proposed and from where, that nothing is saved, the cleaning and hashtag
rules, the logo taken as a picture of the store's own, and the new reading asked through the
outbox when there is none or it is old."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.community import Media
from app.models.identity import Profile
from app.models.images import Image
from app.models.stores import StoreDetailChange
from app.models.system import OutboxJob, Setting, Snapshot
from app.services.browser import PageFetch
from app.services.image_index import ImageIndexService
from app.services.store_check import StoreCheckService
from app.storage import create_s3_client
from tests.db.test_native_store import born_here, verified_native
from tests.images import make_image
from tests.signup_flow import bearer

API = "/api/v1"
PREFILL = f"{API}/me/store/prefill"
LOGO = f"{API}/me/store/prefill/logo"
DETAILS = f"{API}/me/store/details"
PHONES = iter(f"2{n:07d}" for n in range(4700000, 4800000))
PICTURE = "https://cdn.example.test/page/profile.jpg"
RSQ = "\N{RIGHT SINGLE QUOTATION MARK}"  # how Facebook writes "J'aime"
PAGE = (
    f"Jasmin Déco. 2 345 mentions J{RSQ}aime · 12 en parlent. Coussins, nappes et rideaux "
    "brodés à la main à Sousse. Commandes en message ☎ 20 000 000 #faitmain #broderie #sousse"
)
LINE = "Coussins, nappes et rideaux brodés à la main à Sousse. Commandes en message"


def err(r) -> dict:
    return r.json()["error"]


@pytest.fixture
def store(signup, verified_stores):
    """A verified store with a page elsewhere (Instagram): (headers, user id, profile)."""

    async def _store():
        headers, user_id = await signup(next(PHONES))
        profile = await verified_stores.add(uuid.UUID(user_id))
        return headers, user_id, profile

    return _store


async def read_page(
    session,
    bucket: str,
    profile: Profile,
    *,
    description: str | None = PAGE,
    title: str = "Jasmin Déco",
    picture: bytes | None = None,
    result: str = "ok",
    html: bytes = b"<html></html>",
) -> Snapshot:
    """The worker's reading of the page (fake browser), with its picture indexed."""

    async def fetch(url: str) -> PageFetch:
        return PageFetch(
            result=result,
            url=url,
            final_url=url,
            status=200,
            title=title,
            description=description,
            image_url=PICTURE if picture else None,
            image_urls=[PICTURE] if picture else [],
            text="x" * 300,
            html=html,
            screenshot=None,
        )

    async def download(url: str) -> bytes:
        assert picture is not None
        return picture

    s3 = create_s3_client()
    snapshot, _ = await StoreCheckService(
        session, s3, bucket, get_crypto(), fetch
    ).snapshot_profile(profile)
    indexer = ImageIndexService(session, s3, bucket, get_crypto(), download)
    for image_id in list(
        await session.scalars(
            select(Image.id).where(Image.snapshot_id == snapshot.id, Image.status == "pending")
        )
    ):
        assert await indexer.index(image_id) == "indexed"
    await session.commit()
    return snapshot


async def reading_jobs(session, profile: Profile) -> int:
    return await session.scalar(
        select(func.count()).where(
            OutboxJob.job_type == "profile.snapshot",
            OutboxJob.payload["profile_id"].astext == str(profile.id),
        )
    )


# ---------- who ----------


async def test_who_may_ask(api, signup, sms, session, mail):
    assert (await api.get(PREFILL)).status_code == 401
    buyer, _ = await signup(next(PHONES))
    r = await api.get(PREFILL, headers=buyer)
    assert r.status_code == 404 and err(r)["code"] == "no_store"

    # a page whose ownership is not proven yet
    attempt, _ = await signup(
        next(PHONES), account_type="store", store_url="https://www.instagram.com/lin.fil.tn/"
    )
    for r in (await api.get(PREFILL, headers=attempt), await api.post(LOGO, headers=attempt)):
        assert r.status_code == 403 and err(r)["code"] == "store_not_verified"

    # a store born here has no page elsewhere to read, even once verified
    native = bearer(await verified_native(api, sms, session, mail, next(PHONES), "Atelier Nour"))
    for r in (await api.get(PREFILL, headers=native), await api.post(LOGO, headers=native)):
        assert r.status_code == 409 and err(r)["code"] == "no_page_elsewhere"
    unverified = bearer(await born_here(api, sms, next(PHONES), "Atelier Salma"))
    r = await api.get(PREFILL, headers=unverified)
    assert r.status_code == 403 and err(r)["code"] == "store_not_verified"


# ---------- the proposal ----------


async def test_a_proposal_from_the_page_and_nothing_is_saved(api, store, session, test_bucket):
    headers, _, profile = await store()
    snapshot = await read_page(
        session, test_bucket, profile, picture=make_image(seed=7, size=(400, 400))
    )

    r = await api.get(PREFILL, headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["state"] == "ready" and body["refreshing"] is False
    assert body["platform"] == "instagram" and body["page_url"] == profile.url
    assert body["snapshot_id"] == str(snapshot.id)
    assert datetime.fromisoformat(body["snapshot_at"]) == snapshot.created_at
    assert body["last_result"] is None
    assert body["tagline"] == {
        "value": LINE,
        "source": "page_description",
        "shortened": False,
        "removed": ["page_text", "hashtag", "phone_number"],
    }
    assert body["categories"] == {
        "value": ["home"],
        "source": "page_description",
        "words": ["coussin"],
    }
    assert body["hashtags"] == {
        "value": ["faitmain", "broderie", "sousse"],
        "source": "page_description",
        "left_out": 0,
    }
    assert body["logo"]["source"] == "page_picture" and body["logo"]["url"].startswith("http")
    assert body["expires_in"] > 0

    # the button only proposes: the details are untouched, no change logged, no reading asked
    details = (await api.get(DETAILS, headers=headers)).json()
    assert details["tagline"] is None and details["categories"] == []
    assert details["hashtags"] == [] and details["logo"] is None
    assert not await session.scalar(
        select(func.count()).where(StoreDetailChange.profile_id == profile.id)
    )
    assert await reading_jobs(session, profile) == 0

    # what was proposed passes the details' own rules when the store saves it
    r = await api.patch(
        DETAILS,
        json={
            "tagline": body["tagline"]["value"],
            "categories": body["categories"]["value"],
            "hashtags": body["hashtags"]["value"],
        },
        headers=headers,
    )
    assert r.status_code == 200, r.text


async def test_the_bio_in_the_page_source_comes_first(api, store, session, test_bucket):
    """TikTok ships the profile in the page: its bio is read again from the saved HTML."""
    headers, _, profile = await store()
    data = (
        '{"__DEFAULT_SCOPE__": {"webapp.user-detail": {"statusCode": 0, "userInfo": {"user": '
        '{"id": "7391", "uniqueId": "lin.fil", "nickname": "Lin & Fil", '
        '"signature": "Robes en lin cousues à Tunis 🧵 #lin #robe"}}}}}'
    )
    html = (
        '<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
        f"{data}</script></html>"
    ).encode()
    await read_page(
        session,
        test_bucket,
        profile,
        description="Lin & Fil (@lin.fil) on TikTok | 12.3K Likes. 1.2K Followers.",
        html=html,
    )
    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["tagline"]["value"] == "Robes en lin cousues à Tunis 🧵"
    assert body["tagline"]["source"] == "page_bio"
    assert body["hashtags"] == {"value": ["lin", "robe"], "source": "page_bio", "left_out": 0}
    assert body["categories"]["value"] == ["fashion"]
    assert body["logo"] is None  # no picture on that page


async def test_hashtags_follow_the_shop_rules_and_the_limit(api, store, session, test_bucket):
    headers, _, profile = await store()
    session.add(Setting(key="store_hashtags_max", value=2))
    await session.commit()
    await read_page(
        session,
        test_bucket,
        profile,
        description="Robes cousues à Tunis, petites séries. #arnaque #lin #robe #tunis",
    )
    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["tagline"]["value"] == "Robes cousues à Tunis, petites séries."
    # a label word refused, one over the limit of 2
    assert body["hashtags"] == {
        "value": ["lin", "robe"],
        "source": "page_description",
        "left_out": 2,
    }


async def test_unknown_words_or_codes_leave_the_category_empty(api, store, session, test_bucket):
    headers, _, profile = await store()
    session.add(
        Setting(
            key="store_prefill_category_words",
            value={"nope": ["vélo"], "other_child": ["coussin"], "home": ["rideau"]},
        )
    )
    await session.commit()
    await read_page(session, test_bucket, profile, description="Nous réparons des vélos à Sfax.")
    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["tagline"]["value"] == "Nous réparons des vélos à Sfax."
    assert body["categories"] is None and body["hashtags"] is None

    await read_page(session, test_bucket, profile, description="Coussins et rideaux brodés.")
    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["categories"] == {
        "value": ["home"],
        "source": "page_description",
        "words": ["rideau"],
    }


async def test_a_page_with_nothing_of_its_own(api, store, session, test_bucket):
    headers, _, profile = await store()
    await read_page(
        session,
        test_bucket,
        profile,
        description=(
            "1,234 Followers, 56 Following, 78 Posts - See Instagram photos and videos from "
            "Lin & Fil (@lin.fil)"
        ),
    )
    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["state"] == "ready"
    assert body["tagline"] is None and body["categories"] is None
    assert body["hashtags"] is None and body["logo"] is None


# ---------- the logo ----------


async def test_the_page_picture_becomes_my_logo_only_when_kept(api, store, session, test_bucket):
    headers, user_id, profile = await store()
    r = await api.post(LOGO, headers=headers)  # no reading yet
    assert r.status_code == 404 and err(r)["code"] == "page_picture_not_found"
    await read_page(session, test_bucket, profile, picture=make_image(seed=9, size=(500, 500)))

    r = await api.post(LOGO, headers=headers)
    assert r.status_code == 200, r.text
    taken = r.json()
    assert taken["url"].startswith("http")
    media = await session.get(Media, uuid.UUID(taken["id"]))
    assert media.uploader_user_id == uuid.UUID(user_id) and media.status == "ready"
    assert media.mime == "image/jpeg" and media.thumb_key
    # taking it again gives the same picture; the details still have no logo
    assert (await api.post(LOGO, headers=headers)).json()["id"] == taken["id"]
    assert (await api.get(DETAILS, headers=headers)).json()["logo"] is None

    r = await api.patch(DETAILS, json={"logo_media_id": taken["id"]}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["logo"]["id"] == taken["id"]
    # a store with a logo is not offered the page's picture again
    assert (await api.get(PREFILL, headers=headers)).json()["logo"] is None


# ---------- a new reading ----------


async def test_no_reading_yet_asks_for_one_once(api, store, session, test_bucket):
    headers, _, profile = await store()
    for _ in range(2):
        r = await api.get(PREFILL, headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["state"] == "reading" and body["refreshing"] is True
        assert body["snapshot_id"] is None and body["tagline"] is None
    assert await reading_jobs(session, profile) == 1  # the second ask waits for the first

    # the worker reads the page: the proposal is there
    await read_page(session, test_bucket, profile)
    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["state"] == "ready" and body["refreshing"] is False
    assert body["tagline"]["value"] == LINE


async def test_an_old_reading_is_proposed_and_a_new_one_asked(api, store, session, test_bucket):
    headers, _, profile = await store()
    snapshot = await read_page(session, test_bucket, profile)
    old = datetime.now(UTC) - timedelta(days=31)
    await session.execute(update(Snapshot).where(Snapshot.id == snapshot.id).values(created_at=old))
    await session.execute(
        update(Profile).where(Profile.id == profile.id).values(last_checked_at=old)
    )
    await session.commit()

    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["state"] == "ready" and body["refreshing"] is True
    assert body["tagline"]["value"] == LINE  # never waited for
    assert await reading_jobs(session, profile) == 1


async def test_a_page_that_could_not_be_read_lately(api, store, session, test_bucket):
    headers, _, profile = await store()
    await read_page(session, test_bucket, profile, description=None, result="blocked")
    body = (await api.get(PREFILL, headers=headers)).json()
    # read an hour ago (store_snapshot_min_hours): no new reading asked, nothing to propose
    assert body["state"] == "unavailable" and body["refreshing"] is False
    assert body["last_result"] == "blocked"
    assert await reading_jobs(session, profile) == 0


# ---------- the demo ----------


async def test_the_demo_reading_of_jasmin_deco(api, store, session, test_bucket):
    """app/demo/store_prefill.py through the real services: what "Remplir depuis ma page"
    proposes to Jasmin Déco in the live demo."""
    from app.demo.seed import JASMIN
    from app.demo.store_prefill import build_store_prefill

    headers, _, profile = await store()

    class Seeder:
        def __init__(self):
            self.s, self.s3, self.bucket = session, create_s3_client(), test_bucket
            self.crypto = get_crypto()
            self.report: list[str] = []
            self.cheat: list[tuple[str, str]] = []

        async def profile(self, url: str) -> Profile:
            assert url == JASMIN
            return profile

    seeder = Seeder()
    await build_store_prefill(seeder)
    await session.commit()
    assert seeder.report and seeder.cheat

    body = (await api.get(PREFILL, headers=headers)).json()
    assert body["state"] == "ready"
    assert body["tagline"]["value"] == LINE
    assert body["categories"]["value"] == ["home"]
    assert body["hashtags"]["value"] == ["faitmain", "broderie", "sousse"]
    assert body["logo"] is not None
