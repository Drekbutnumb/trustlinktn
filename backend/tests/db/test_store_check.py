import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.system import OutboxJob, Snapshot
from app.services.browser import PageFetch, fetch_page
from app.services.identity.service import IdentityService
from app.services.store_check import MAX_CHECKS_PER_CHALLENGE, StoreCheckService
from app.storage import create_s3_client

OWNER = "98765432"
STORE = "https://www.instagram.com/chic.store.tn/"
BIO_TEXT = "Vêtements femme 🇹🇳 livraison 58 wilayas. " * 8


class _Pages(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, status: int, body: str, headers: dict | None = None):
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body.encode())

    def do_GET(self):
        if self.path == "/store":
            self._send(
                200,
                f"""<html><head><title>Chic Store</title>
                <meta property="og:description" content="Bio: TL-7F3K9Q"></head>
                <body><h1>Chic Store</h1><p>{BIO_TEXT}</p></body></html>""",
            )
        elif self.path == "/wall":
            self._send(
                200,
                f"""<html><head><title>Chic Store</title>
                <meta property="og:description" content="Bio: livraison 58 wilayas"></head>
                <body><h1>Chic Store</h1><p>{BIO_TEXT}</p>
                <section><h2>Publications des visiteurs</h2>
                <p>Visiteur : TL-7F3K9Q</p></section></body></html>""",
            )
        elif self.path == "/profile":
            self._send(
                200,
                f"""<html><head><title>TikTok - Make Your Day</title></head>
                <body style="margin:0;background:#fff">
                <div data-e2e="user-page" style="padding:40px">
                <img data-e2e="user-avatar" width="120" height="120"
                  style="background:#e70013;display:inline-block">
                <h1 data-e2e="user-title">chic.store</h1>
                <h2 data-e2e="user-subtitle">Chic Store</h2>
                <h2 data-e2e="user-bio">{BIO_TEXT}</h2></div>
                <div style="height:1400px"></div>
                <div id="captcha-verify-container-main-page" style="position:fixed;inset:0;
                  background:rgb(0,200,0)">puzzle</div></body></html>""",
            )
        elif self.path == "/private":
            self._send(302, "", {"Location": "/accounts/login/?next=/private"})
        elif self.path.startswith("/accounts/login/"):
            self._send(200, f"<html><body><h1>Log in</h1><p>{BIO_TEXT}</p></body></html>")
        elif self.path == "/shell":
            self._send(200, "<html><body><div id='app'>Loading…</div></body></html>")
        else:
            self._send(404, "<html><body>Not found</body></html>")


@pytest.fixture(scope="module")
def site():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Pages)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


@pytest.mark.browser
async def test_real_browser_reads_public_page(site):
    page = await fetch_page(f"{site}/store")
    assert page.result == "ok" and page.status == 200
    assert "TL-7F3K9Q" in page.owner_text
    assert page.screenshot and page.screenshot.startswith(b"\x89PNG")
    assert page.content_hash and len(page.content_hash) == 64


@pytest.mark.browser
async def test_real_browser_keeps_visitor_posts_out_of_the_owner_text(site):
    page = await fetch_page(f"{site}/wall")
    assert page.result == "ok"
    assert "TL-7F3K9Q" not in page.owner_text
    assert "TL-7F3K9Q" in page.text


@pytest.mark.browser
async def test_real_browser_crops_the_profile_header_without_the_captcha(site):
    import io

    from PIL import Image

    page = await fetch_page(f"{site}/profile")
    assert page.result == "ok" and page.bio_shot
    full = Image.open(io.BytesIO(page.screenshot)).convert("RGB")
    bio = Image.open(io.BytesIO(page.bio_shot)).convert("RGB")
    assert bio.width < full.width and bio.height < full.height / 2
    for img in (full, bio):
        green = sum(1 for p in img.getdata() if p == (0, 200, 0))
        assert green < img.width * img.height * 0.01
    assert any(p[0] > 200 and p[1] < 40 for p in bio.getdata())


@pytest.mark.browser
async def test_real_browser_detects_blocks(site):
    assert (await fetch_page(f"{site}/private")).result == "blocked"
    assert (await fetch_page(f"{site}/shell")).result == "blocked"
    assert (await fetch_page(f"{site}/missing")).result == "not_found"


def fake_fetcher(
    result: str,
    text: str = "",
    final_url: str | None = None,
    profile=None,
    body: str = BIO_TEXT,
    title: str = "Chic Store",
    bio_shot: bytes | None = None,
):
    async def _fetch(url: str) -> PageFetch:
        return PageFetch(
            result=result,
            url=url,
            final_url=final_url or url,
            status=200,
            title=title,
            description=text,
            text=body,
            html=b"<html>snapshot</html>",
            screenshot=b"\x89PNG fake",
            bio_shot=bio_shot,
            profile=profile,
        )

    return _fetch


@pytest.fixture
def checker_for(session, test_bucket):
    def make(fetcher):
        return StoreCheckService(session, create_s3_client(), test_bucket, get_crypto(), fetcher)

    return make


async def start_and_request(api, signup):
    owner, _ = await signup(OWNER)
    challenge = (
        await api.post("/api/v1/stores/ownership", json={"url": STORE}, headers=owner)
    ).json()["challenge"]
    r = await api.post(f"/api/v1/stores/ownership/{challenge['id']}/check", headers=owner)
    assert r.status_code == 200 and r.json()["status"] == "checking"
    return owner, challenge


async def test_check_finds_code_and_verifies(api, signup, session, checker_for, test_bucket):
    owner, challenge = await start_and_request(api, signup)
    assert (
        await session.scalar(select(func.count()).where(OutboxJob.job_type == "ownership.check"))
        == 1
    )

    svc = checker_for(fake_fetcher("ok", f"Bio: {challenge['code']} livraison"))
    assert await svc.run_check(challenge["id"]) == "verified"
    await session.commit()

    ch = await session.get(OwnershipChallenge, challenge["id"])
    snap = await session.get(Snapshot, ch.snapshot_id)
    assert (ch.method, snap.result) == ("bio_code", "ok")
    stored = create_s3_client().get_object(Bucket=test_bucket, Key=snap.screenshot_key)
    assert stored["Body"].read().startswith(b"\x89PNG")
    assert len((await api.get("/api/v1/stores/mine", headers=owner)).json()) == 1


async def test_blocked_check_keeps_challenge_open(api, signup, session, checker_for):
    owner, challenge = await start_and_request(api, signup)
    assert await checker_for(fake_fetcher("blocked")).run_check(challenge["id"]) == "pending"
    await session.commit()
    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}", headers=owner)
    assert (r.json()["status"], r.json()["last_check_result"]) == ("pending", "blocked")
    assert "screenshot" in r.json()["last_check_message"]


async def test_check_is_idempotent(api, signup, session, checker_for):
    _, challenge = await start_and_request(api, signup)
    svc = checker_for(fake_fetcher("ok", "no code here"))
    assert await svc.run_check(challenge["id"]) == "pending"
    assert await svc.run_check(challenge["id"]) == "ignored"


async def test_check_attempts_are_capped(api, signup, session):
    owner, challenge = await start_and_request(api, signup)
    ch = await session.get(OwnershipChallenge, challenge["id"])
    ch.status, ch.attempts = "pending", MAX_CHECKS_PER_CHALLENGE
    await session.commit()
    r = await api.post(f"/api/v1/stores/ownership/{challenge['id']}/check", headers=owner)
    assert r.json()["error"]["code"] == "too_many_checks"


async def test_share_link_resolves_to_real_profile(session, checker_for):
    identity = IdentityService(session, get_crypto())
    share, _ = await identity.add("profile", "https://www.facebook.com/share/1AbCdEf/")
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == share.id))
    assert profile.needs_resolution

    svc = checker_for(fake_fetcher("ok", final_url="https://www.facebook.com/chic.store.tn"))
    await svc.snapshot_profile(profile)
    await session.commit()

    real = await identity.find("profile", "facebook.com/chic.store.tn")
    assert real is not None
    assert await identity.cluster_id_of(real.id) == await identity.cluster_id_of(share.id)
    assert profile.needs_resolution is False


async def test_tiktok_bio_code_verifies(api, signup, session, checker_for):
    owner, _ = await signup(OWNER)
    challenge = (
        await api.post(
            "/api/v1/stores/ownership",
            json={"url": "https://www.tiktok.com/@chic.store"},
            headers=owner,
        )
    ).json()["challenge"]
    await api.post(f"/api/v1/stores/ownership/{challenge['id']}/check", headers=owner)
    data = {
        "internal_id": "7301",
        "handle": "chic.store",
        "name": "Chic",
        "bio": f"Livraison 58 wilayas | {challenge['code']}",
        "avatar_url": None,
    }
    fetcher = fake_fetcher("ok", "", profile=data)
    assert await checker_for(fetcher).run_check(challenge["id"]) == "verified"


@pytest.mark.parametrize("where", ["bio", "description", "title"])
async def test_code_where_only_the_owner_writes_verifies(where, api, signup, session, checker_for):
    owner, challenge = await start_and_request(api, signup)
    line = f"Chic Store | {challenge['code']}"
    fetcher = fake_fetcher(
        "ok",
        line if where == "description" else "Vêtements femme",
        title=line if where == "title" else "Chic Store",
        profile={"internal_id": "7301", "handle": "chic.store.tn", "bio": line}
        if where == "bio"
        else None,
    )
    assert await checker_for(fetcher).run_check(challenge["id"]) == "verified"
    await session.commit()
    ch = await session.get(OwnershipChallenge, challenge["id"])
    assert (ch.method, ch.last_check_result) == ("bio_code", "code_found")
    assert len((await api.get("/api/v1/stores/mine", headers=owner)).json()) == 1


async def test_code_only_in_a_visitor_post_goes_to_a_moderator(api, signup, session, checker_for):
    from tests.db.test_ownership import make_staff

    owner, challenge = await start_and_request(api, signup)
    wall = f"{BIO_TEXT}\nPublications des visiteurs\nSalem : {challenge['code']}"
    fetcher = fake_fetcher("ok", "Vêtements femme | livraison partout", body=wall)
    assert await checker_for(fetcher).run_check(challenge["id"]) == "pending_review"
    await session.commit()

    ch = await session.get(OwnershipChallenge, challenge["id"])
    assert (ch.status, ch.method, ch.last_check_result) == (
        "pending_review",
        "bio_code",
        "code_in_page_body",
    )
    assert (await api.get("/api/v1/stores/mine", headers=owner)).json() == []
    verified_jobs = select(func.count()).where(OutboxJob.job_type == "store.verified")
    assert await session.scalar(verified_jobs) == 0

    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}", headers=owner)
    assert r.json()["status"] == "pending_review" and r.json()["last_check_message"]
    r = await api.post(f"/api/v1/stores/ownership/{challenge['id']}/check", headers=owner)
    assert r.json()["error"]["code"] == "challenge_closed"

    mod = await make_staff(signup, session)
    [item] = (await api.get("/api/v1/moderation/ownership", headers=mod)).json()
    assert (item["id"], item["last_check_result"], item["evidence_id"]) == (
        challenge["id"],
        "code_in_page_body",
        None,
    )
    assert item["snapshot_id"] == str(ch.snapshot_id)
    r = await api.post(
        f"/api/v1/moderation/ownership/{challenge['id']}/decision",
        json={"decision": "reject", "reason": "Le code est dans un commentaire d'un visiteur"},
        headers=mod,
    )
    assert r.json()["status"] == "rejected"
    assert (await api.get("/api/v1/stores/mine", headers=owner)).json() == []


async def test_store_bound_to_account_id_and_rename_detected(session, checker_for):
    from app.models.identity import ProfileHandleHistory

    identity = IdentityService(session, get_crypto())
    old, _ = await identity.add("profile", "https://www.tiktok.com/@chic.store")
    old_profile = await session.scalar(select(Profile).where(Profile.identifier_id == old.id))
    account = {
        "internal_id": "7301",
        "handle": "chic.store",
        "bio": "",
        "name": None,
        "avatar_url": None,
    }
    await checker_for(fake_fetcher("ok", profile=account)).snapshot_profile(old_profile)
    assert old_profile.platform_internal_id == "7301"

    new, _ = await identity.add("profile", "https://www.tiktok.com/@chic.store.2026")
    new_profile = await session.scalar(select(Profile).where(Profile.identifier_id == new.id))
    renamed = {**account, "handle": "chic.store.2026"}
    await checker_for(fake_fetcher("ok", profile=renamed)).snapshot_profile(new_profile)
    await session.commit()

    assert await identity.cluster_id_of(old.id) == await identity.cluster_id_of(new.id)
    handles = list(
        await session.scalars(
            select(ProfileHandleHistory.handle)
            .where(ProfileHandleHistory.profile_id == old_profile.id)
            .order_by(ProfileHandleHistory.seen_from)
        )
    )
    assert handles == ["chic.store", "chic.store.2026"]


async def test_recycled_handle_is_not_linked(session, checker_for):
    identity = IdentityService(session, get_crypto())
    ident, _ = await identity.add("profile", "https://www.tiktok.com/@deals.tn")
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    profile.platform_internal_id = "1111"
    other_account = {
        "internal_id": "2222",
        "handle": "deals.tn",
        "bio": "",
        "name": None,
        "avatar_url": None,
    }
    await checker_for(fake_fetcher("ok", profile=other_account)).snapshot_profile(profile)
    assert profile.platform_internal_id == "1111"


@pytest.mark.browser
def test_real_browser_works_on_the_dev_server_loop(site):
    import asyncio
    import sys

    if sys.platform != "win32":
        pytest.skip("Windows event loop specific")
    page = asyncio.run(fetch_page(f"{site}/store"), loop_factory=asyncio.SelectorEventLoop)
    assert page.result == "ok" and "TL-7F3K9Q" in page.owner_text


async def test_unreachable_page_is_an_error_not_a_crash():
    assert (await fetch_page("http://127.0.0.1:9/nothing", timeout_ms=3_000)).result == "error"


async def test_crashed_check_goes_back_to_pending(api, signup, session, checker_for):
    owner, challenge = await start_and_request(api, signup)

    async def broken(url):
        raise RuntimeError("Execution context was destroyed")

    assert await checker_for(broken).run_check(challenge["id"]) == "pending"
    await session.commit()
    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}", headers=owner)
    assert (r.json()["status"], r.json()["last_check_result"]) == ("pending", "error")

    r = await api.post(f"/api/v1/stores/ownership/{challenge['id']}/check", headers=owner)
    assert r.json()["status"] == "checking"

    class StorageDown:
        def put_object(self, **kwargs):
            raise OSError("storage down")

    svc = StoreCheckService(session, StorageDown(), "x", get_crypto(), fake_fetcher("ok"))
    assert await svc.run_check(challenge["id"]) == "pending"
    await session.commit()
    ch = await session.get(OwnershipChallenge, challenge["id"])
    assert (ch.status, ch.last_check_result, ch.attempts) == ("pending", "error", 2)
    assert await session.scalar(select(func.count()).select_from(Snapshot)) == 1


async def test_recycled_handle_page_is_not_this_store(api, signup, session, checker_for):
    _, challenge = await start_and_request(api, signup)
    ch = await session.get(OwnershipChallenge, challenge["id"])
    profile = await session.get(Profile, ch.profile_id)
    profile.platform_internal_id = "1111"
    await session.commit()
    other_account = {
        "internal_id": "2222",
        "handle": "chic.store.tn",
        "bio": f"new owner of the handle {challenge['code']}",
        "name": None,
        "avatar_url": None,
    }
    fetcher = fake_fetcher("ok", profile=other_account)
    assert await checker_for(fetcher).run_check(challenge["id"]) == "pending"
    await session.commit()
    assert ch.last_check_result == "other_account"
    snap = await session.get(Snapshot, ch.snapshot_id)
    assert snap.result == "other_account"
    jobs = await session.scalar(
        select(func.count()).where(OutboxJob.job_type.in_(["image.index", "store.verified"]))
    )
    assert jobs == 0


async def test_renamed_store_shows_its_earlier_handles(session, checker_for):
    from app.models.identity import ProfileHandleHistory

    identity = IdentityService(session, get_crypto())
    old, _ = await identity.add("profile", "https://www.tiktok.com/@deals.one")
    old_profile = await session.scalar(select(Profile).where(Profile.identifier_id == old.id))
    account = {"internal_id": "9001", "handle": "deals.one", "bio": "", "name": None}
    await checker_for(fake_fetcher("ok", profile=account)).snapshot_profile(old_profile)
    new, _ = await identity.add("profile", "https://www.tiktok.com/@deals.two")
    new_profile = await session.scalar(select(Profile).where(Profile.identifier_id == new.id))
    renamed = {**account, "handle": "deals.two"}
    await checker_for(fake_fetcher("ok", profile=renamed)).snapshot_profile(new_profile)
    await session.commit()
    handles = set(
        await session.scalars(
            select(ProfileHandleHistory.handle).where(
                ProfileHandleHistory.profile_id == new_profile.id
            )
        )
    )
    assert handles == {"deals.one", "deals.two"}


async def test_short_link_account_goes_to_the_real_profile(session, checker_for):
    identity = IdentityService(session, get_crypto())
    short, _ = await identity.add("profile", "https://vm.tiktok.com/ZMabc123/")
    short_profile = await session.scalar(select(Profile).where(Profile.identifier_id == short.id))
    account = {"internal_id": "7302", "handle": "chic.shop", "bio": "", "name": None}
    fetcher = fake_fetcher(
        "ok", final_url="https://www.tiktok.com/@chic.shop?lang=fr", profile=account
    )
    await checker_for(fetcher).snapshot_profile(short_profile)
    await session.commit()
    real = await identity.find("profile", "tiktok.com/@chic.shop")
    real_profile = await session.scalar(select(Profile).where(Profile.identifier_id == real.id))
    assert (real_profile.platform_internal_id, short_profile.platform_internal_id) == (
        "7302",
        None,
    )


async def test_staff_snapshot_now_and_view_it(api, signup, session, test_bucket):
    from sqlalchemy import update

    from app.api.v1.stores import get_store_check
    from app.main import app
    from app.models.users import User

    mod, mod_id = await signup("55123456")
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    app.dependency_overrides[get_store_check] = lambda: StoreCheckService(
        session, create_s3_client(), test_bucket, get_crypto(), fake_fetcher("ok", "Bio")
    )
    r = await api.post("/api/v1/moderation/profiles/snapshot", json={"url": STORE}, headers=mod)
    assert r.status_code == 200, r.text
    snap = r.json()
    assert snap["result"] == "ok" and snap["store"]["handle"] == "chic.store.tn"
    assert snap["screenshot_url"].startswith("http")

    r = await api.get(f"/api/v1/moderation/snapshots/{snap['id']}", headers=mod)
    assert r.json()["id"] == snap["id"] and r.json()["has_screenshot"]
    owner, _ = await signup(OWNER)
    r = await api.get(f"/api/v1/moderation/snapshots/{snap['id']}", headers=owner)
    assert r.status_code == 403


async def verified_owner(api, signup, session, checker_for):
    owner, challenge = await start_and_request(api, signup)
    svc = checker_for(fake_fetcher("ok", f"Bio: {challenge['code']} livraison"))
    assert await svc.run_check(challenge["id"]) == "verified"
    await session.commit()
    return owner, challenge


async def test_receipt_shows_the_owner_what_the_check_read(api, signup, session, checker_for):
    owner, challenge = await verified_owner(api, signup, session, checker_for)
    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}/receipt", headers=owner)
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "verified" and body["title"] == "Chic Store"
    assert challenge["code"] in body["description"]
    assert body["screenshot_url"] and body["store"]["platform"]
    assert body["bio_url"] is None
    stranger, _ = await signup("22999888")
    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}/receipt", headers=stranger)
    assert r.status_code == 404


async def test_receipt_before_any_reading_is_not_found(api, signup):
    owner, challenge = await start_and_request(api, signup)
    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}/receipt", headers=owner)
    assert r.status_code == 404


async def test_not_my_account_undoes_the_verification(api, signup, session, checker_for):
    owner, challenge = await verified_owner(api, signup, session, checker_for)
    assert len((await api.get("/api/v1/stores/mine", headers=owner)).json()) == 1
    r = await api.post(f"/api/v1/stores/ownership/{challenge['id']}/withdraw", headers=owner)
    assert r.status_code == 200 and r.json()["status"] == "withdrawn"
    assert (await api.get("/api/v1/stores/mine", headers=owner)).json() == []
    period = await session.scalar(
        select(OwnershipPeriod).where(OwnershipPeriod.challenge_id == challenge["id"])
    )
    await session.refresh(period)
    assert period.ended_at is not None and period.ended_reason == "owner_withdrew"
    again = await api.post(f"/api/v1/stores/ownership/{challenge['id']}/withdraw", headers=owner)
    assert again.status_code == 409 and again.json()["error"]["code"] == "challenge_closed"


async def test_only_a_verified_check_can_be_withdrawn(api, signup):
    owner, challenge = await start_and_request(api, signup)
    r = await api.post(f"/api/v1/stores/ownership/{challenge['id']}/withdraw", headers=owner)
    assert r.status_code == 409


async def test_receipt_gives_the_close_up_of_the_header(api, signup, session, checker_for):
    owner, challenge = await start_and_request(api, signup)
    fetcher = fake_fetcher("ok", f"Bio: {challenge['code']}", bio_shot=b"\x89PNG close-up")
    assert await checker_for(fetcher).run_check(challenge["id"]) == "verified"
    await session.commit()
    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}/receipt", headers=owner)
    assert r.status_code == 200 and "-bio.png" in r.json()["bio_url"]


async def test_receipt_picture_is_the_page_picture_until_a_logo_is_set(
    api, signup, session, checker_for
):
    owner, challenge = await verified_owner(api, signup, session, checker_for)
    r = await api.get(f"/api/v1/stores/ownership/{challenge['id']}/receipt", headers=owner)
    assert r.status_code == 200 and r.json()["picture_url"] is None
