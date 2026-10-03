"""GET /me/store, skip the first product, open the store (build map STO-4, STO-6 set-up part),
and the lock: a store account that is not verified yet is refused every store action."""

import itertools
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.community import Community
from app.models.identity import Identifier, Profile
from app.models.ownership import NATIVE_VALID_UNTIL, OwnershipChallenge, OwnershipPeriod
from app.models.stores import StoreDelivery, StoreDeliveryZone, StoreDetailChange, StoreDetails
from app.models.system import Lookup, Setting
from app.models.users import User
from app.services.ownership import new_code
from app.services.store_setup import AVAILABLE_ACTIONS, LOCKED_UNTIL_VERIFIED, STEP_KEYS
from tests.signup_flow import nickname_for

API = "/api/v1"
BUYER, OWNER, OTHER = "22300001", "22300002", "22300003"
PAGE_URL = "https://www.instagram.com/atelier.lina.tn/"
SLUGS = (f"atelier-lina-{n}" for n in itertools.count(1))

LOCKED = [
    "add_product",
    "receive_orders",
    "publish_as_store",
    "check_buyer",
    "report_buyer",
    "public_page",
    "claim_as_store",
]
AVAILABLE = ["browse", "buy", "read", "contact_moderator"]


def base_url() -> str:
    return get_settings().public_base_url.rstrip("/")


def steps_of(body: dict) -> dict[str, tuple[bool, bool]]:
    assert [s["key"] for s in body["steps"]] == list(STEP_KEYS)
    return {s["key"]: (s["done"], s["skipped"]) for s in body["steps"]}


async def my_store(api, headers) -> dict:
    r = await api.get(f"{API}/me/store", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- building the states ----------


async def page_store(signup, phone: str = OWNER) -> tuple[dict, uuid.UUID]:
    """A store with a page elsewhere, right after sign-up: its code is waiting (pending)."""
    headers, user_id = await signup(phone, account_type="store", store_url=PAGE_URL)
    return headers, uuid.UUID(user_id)


async def challenge_of(session, user_id: uuid.UUID) -> OwnershipChallenge:
    return await session.scalar(
        select(OwnershipChallenge)
        .where(OwnershipChallenge.user_id == user_id)
        .order_by(OwnershipChallenge.created_at.desc())
    )


async def grant(session, challenge: OwnershipChallenge, days_ago: int = 0) -> OwnershipPeriod:
    """The page store's own challenge succeeds (code found): a 90-day social period."""
    now = datetime.now(UTC)
    challenge.status, challenge.method = "verified", "bio_code"
    challenge.attempts, challenge.last_check_result = 1, "code_found"
    period = OwnershipPeriod(
        profile_id=challenge.profile_id,
        user_id=challenge.user_id,
        challenge_id=challenge.id,
        started_at=now - timedelta(days=days_ago),
        valid_until=now - timedelta(days=days_ago) + timedelta(days=90),
    )
    session.add(period)
    await session.commit()
    return period


async def native_store(
    session, user_id: uuid.UUID, *, verified: bool, days_ago: int = 0
) -> tuple[Profile, OwnershipChallenge]:
    """A store born here (built with the models: its sign-up is another agent's part): profile on
    the internal platform, an `email` challenge, and once the e-mail is confirmed a native period
    that never expires."""
    crypto = get_crypto()
    slug = next(SLUGS)
    url = f"https://trustlink.tn/stores/{slug}"
    ident = Identifier(
        type_code="profile",
        value_hmac=crypto.hmac("profile", url),
        hmac_key_version=crypto.hmac_version,
        value_encrypted=crypto.encrypt(url, aad="profile"),
        display_hint=f"trustlinktn/{slug}",
        first_source="test",
    )
    session.add(ident)
    await session.flush()
    profile = Profile(
        platform_code="trustlinktn", current_handle=slug, url=url, identifier_id=ident.id
    )
    session.add(profile)
    await session.flush()
    now = datetime.now(UTC)
    challenge = OwnershipChallenge(
        user_id=user_id,
        profile_id=profile.id,
        code=new_code(),
        status="verified" if verified else "pending",
        method="email",
        expires_at=now + timedelta(hours=48),
    )
    session.add(challenge)
    await session.flush()
    if verified:
        session.add(
            OwnershipPeriod(
                profile_id=profile.id,
                user_id=user_id,
                challenge_id=challenge.id,
                started_at=now - timedelta(days=days_ago),
                valid_until=NATIVE_VALID_UNTIL,
                verification_kind="native",
            )
        )
    user = await session.get(User, user_id)
    user.account_type = "store"
    await session.commit()
    return profile, challenge


async def here_store(signup, session, phone: str = OWNER, **kw):
    headers, user_id = await signup(phone)
    profile, challenge = await native_store(session, uuid.UUID(user_id), **kw)
    return headers, uuid.UUID(user_id), profile, challenge


async def verified_store(signup, verified_stores, phone: str = OWNER):
    """(headers, user id, store) of a store verified 30 days ago (conftest's verified_stores)."""
    headers, user_id = await signup(phone)
    store = await verified_stores.add(uuid.UUID(user_id))
    return headers, uuid.UUID(user_id), store


async def ready_details(session, profile_id: uuid.UUID, user_id: uuid.UUID) -> StoreDetails:
    """Identity, delivery and returns done (the first product is left to skip)."""
    details = StoreDetails(
        profile_id=profile_id,
        owner_user_id=user_id,
        name="Atelier Lina",
        tagline="Robes en lin cousues à Sfax",
        store_type_code="make",
        category_codes=["fashion"],
        return_policy_code="exchange_7d",
    )
    session.add(details)
    session.add(
        StoreDelivery(
            profile_id=profile_id, mode_codes=["carrier"], fee_plan_code="flat", flat_fee=7
        )
    )
    await session.commit()
    return details


# ---------- GET /me/store ----------


async def test_buyer_account_has_no_store(api, signup):
    headers, _ = await signup(BUYER)
    body = await my_store(api, headers)
    assert body["kind"] is None and body["profile"] is None
    v = body["verification"]
    assert v["state"] == "none" and v["kind"] is None and v["challenge_id"] is None
    assert body["locked_actions"] == [] and body["available_actions"] == []
    assert steps_of(body) == {k: (False, False) for k in STEP_KEYS}
    assert body["ready_to_open"] is False and body["status"] == "in_preparation"
    assert body["opened_at"] is None and body["page_url"] is None


async def test_needs_sign_in(api):
    r = await api.get(f"{API}/me/store")
    assert r.status_code == 401


async def test_page_store_pending_with_its_code(api, signup, session):
    headers, user_id = await page_store(signup)
    challenge = await challenge_of(session, user_id)
    body = await my_store(api, headers)
    assert body["kind"] == "page"
    profile = await session.get(Profile, challenge.profile_id)
    assert body["profile"] == {
        "profile_id": str(profile.id),
        "platform": "instagram",
        "handle": profile.current_handle,
        "url": profile.url,
        "name": profile.current_handle,  # no details yet: the handle
    }
    v = body["verification"]
    assert v["state"] == "pending" and v["kind"] == "social"
    assert v["challenge_id"] == str(challenge.id) and v["code"] == challenge.code
    assert datetime.fromisoformat(v["expires_at"]) == challenge.expires_at
    assert v["attempts"] == 0 and v["email_hint"] is None
    assert v["verified_at"] is None and v["valid_until"] is None
    # Before verification a store is a buyer: what verification unlocks, what it can do now.
    assert body["locked_actions"] == LOCKED == list(LOCKED_UNTIL_VERIFIED)
    assert body["available_actions"] == AVAILABLE == list(AVAILABLE_ACTIONS)
    assert steps_of(body) == {k: (False, False) for k in STEP_KEYS}
    assert body["ready_to_open"] is False and body["status"] == "in_preparation"

    # A check that did not find the code: still pending, the attempts and the result kept.
    challenge.status, challenge.method = "failed", "bio_code"
    challenge.attempts, challenge.last_check_result = 2, "code_not_found"
    await session.commit()
    v = (await my_store(api, headers))["verification"]
    assert v["state"] == "pending" and v["method"] == "bio_code"
    assert v["attempts"] == 2 and v["last_check_result"] == "code_not_found"


@pytest.mark.parametrize(
    ("status", "method", "state"),
    [
        ("checking", "bio_code", "checking"),
        ("pending_review", "screenshot", "review"),
        ("rejected", "screenshot", "refused"),
        ("expired", None, "expired"),
    ],
)
async def test_page_store_challenge_states(api, signup, session, status, method, state):
    headers, user_id = await page_store(signup)
    challenge = await challenge_of(session, user_id)
    challenge.status, challenge.method = status, method
    if status == "rejected":
        challenge.decision_reason = "The code is not on the page in the screenshot."
    await session.commit()
    v = (await my_store(api, headers))["verification"]
    assert v["state"] == state and v["kind"] == "social" and v["method"] == method
    assert v["challenge_id"] == str(challenge.id) and v["code"] == challenge.code
    if state == "refused":
        assert v["refused_reason"] == "The code is not on the page in the screenshot."
    else:
        assert v["refused_reason"] is None


async def test_page_store_code_past_48h_shows_expired(api, signup, session):
    headers, user_id = await page_store(signup)
    challenge = await challenge_of(session, user_id)
    challenge.expires_at = datetime.now(UTC) - timedelta(minutes=1)  # still "pending" in the row
    await session.commit()
    assert (await my_store(api, headers))["verification"]["state"] == "expired"


async def test_page_store_verified_then_lapsed(api, signup, session):
    headers, user_id = await page_store(signup)
    challenge = await challenge_of(session, user_id)
    period = await grant(session, challenge, days_ago=10)
    body = await my_store(api, headers)
    v = body["verification"]
    assert v["state"] == "verified" and v["kind"] == "social" and v["method"] == "bio_code"
    assert v["challenge_id"] == str(challenge.id) and v["code"] is None
    assert datetime.fromisoformat(v["verified_at"]) == period.started_at
    assert datetime.fromisoformat(v["valid_until"]) == period.valid_until  # the 90-day end
    assert body["locked_actions"] == [] and body["available_actions"] == AVAILABLE
    assert body["profile"]["profile_id"] == str(challenge.profile_id)

    # The 90 days ran out: verify again (the store is locked again).
    period.valid_until = datetime.now(UTC) - timedelta(minutes=1)
    await session.commit()
    body = await my_store(api, headers)
    assert body["kind"] == "page" and body["verification"]["state"] == "expired"
    assert body["locked_actions"] == LOCKED


async def test_store_born_here_pending_shows_where_the_email_went(api, signup, session):
    headers, _, profile, challenge = await here_store(signup, session, verified=False)
    body = await my_store(api, headers)
    assert body["kind"] == "here"
    assert body["profile"]["platform"] == "trustlinktn"
    assert body["profile"]["handle"] == profile.current_handle == body["profile"]["name"]
    v = body["verification"]
    assert v["state"] == "pending" and v["kind"] == "native" and v["method"] == "email"
    assert v["challenge_id"] == str(challenge.id)
    assert v["code"] is None and v["expires_at"] is None  # the code went by e-mail
    assert v["email_hint"] == f"{nickname_for(OWNER)[0]}•••@example.test"
    assert body["locked_actions"] == LOCKED


async def test_store_born_here_verified_never_expires(api, signup, session):
    headers, user_id, profile, _ = await here_store(signup, session, verified=True)
    period = await session.scalar(select(OwnershipPeriod).where(OwnershipPeriod.user_id == user_id))
    body = await my_store(api, headers)
    assert body["kind"] == "here" and body["profile"]["profile_id"] == str(profile.id)
    v = body["verification"]
    assert v["state"] == "verified" and v["kind"] == "native" and v["method"] == "email"
    assert datetime.fromisoformat(v["verified_at"]) == period.started_at
    assert v["valid_until"] is None  # never re-verified
    assert body["locked_actions"] == [] and body["available_actions"] == AVAILABLE


async def test_name_comes_from_the_details(api, signup, session, verified_stores):
    headers, user_id, store = await verified_store(signup, verified_stores)
    session.add(StoreDetails(profile_id=store.id, owner_user_id=user_id, name="Atelier Lina"))
    await session.commit()
    assert (await my_store(api, headers))["profile"]["name"] == "Atelier Lina"


async def test_suspended_account_can_read_but_not_change(api, signup, session, verified_stores):
    headers, user_id, _ = await verified_store(signup, verified_stores)
    user = await session.get(User, user_id)
    user.status = "suspended"
    await session.commit()
    assert (await my_store(api, headers))["verification"]["state"] == "verified"
    for path in ("skip-first-product", "open"):
        r = await api.post(f"{API}/me/store/{path}", headers=headers)
        assert r.status_code == 403 and r.json()["error"]["code"] == "account_inactive"


# ---------- the four steps ----------


async def test_identity_step(api, signup, session, verified_stores):
    headers, user_id, store = await verified_store(signup, verified_stores)
    details = StoreDetails(profile_id=store.id, owner_user_id=user_id, tagline="Robes")
    session.add(details)
    await session.commit()

    async def identity() -> bool:
        return steps_of(await my_store(api, headers))["identity"][0]

    assert not await identity()  # line too short, no type, no category
    details.tagline = "Robes en lin cousues à Sfax"
    await session.commit()
    assert not await identity()  # no type, no category
    details.store_type_code = "make"
    await session.commit()
    assert not await identity()  # no category
    details.category_codes = ["fashion"]
    await session.commit()
    assert await identity()
    details.tagline = "  Robes      "  # spaces do not count
    await session.commit()
    assert not await identity()
    details.tagline = "Robes en lin cousues à Sfax"
    session.add(Setting(key="store_tagline_min_length", value=40))  # the length is a setting
    await session.commit()
    assert not await identity()


@pytest.mark.parametrize(
    ("delivery", "zones", "done"),
    [
        ({"mode_codes": [], "fee_plan_code": "flat", "flat_fee": 7}, [], False),  # no mode
        ({"mode_codes": ["carrier"]}, [], False),  # no fee plan
        ({"mode_codes": ["carrier"], "fee_plan_code": "flat"}, [], False),
        ({"mode_codes": ["carrier"], "fee_plan_code": "flat", "flat_fee": 0}, [], True),
        ({"mode_codes": ["own"], "fee_plan_code": "flat_south", "flat_fee": 7}, [], False),
        (
            {"mode_codes": ["own"], "fee_plan_code": "flat_south", "flat_fee": 7, "south_fee": 9},
            [],
            True,
        ),
        ({"mode_codes": ["pickup"], "fee_plan_code": "per_governorate"}, [], False),
        (
            {"mode_codes": ["carrier"], "fee_plan_code": "per_governorate"},
            [("tunis", True, None)],  # served, no fee
            False,
        ),
        (
            {"mode_codes": ["carrier"], "fee_plan_code": "per_governorate"},
            [("tataouine", False, Decimal("12"))],  # a fee but not served
            False,
        ),
        (
            {"mode_codes": ["carrier"], "fee_plan_code": "per_governorate"},
            [("tunis", True, Decimal("7")), ("tataouine", False, None)],
            True,
        ),
    ],
)
async def test_delivery_step(api, signup, session, verified_stores, delivery, zones, done):
    headers, _, store = await verified_store(signup, verified_stores)
    assert steps_of(await my_store(api, headers))["delivery"] == (False, False)  # no row
    session.add(StoreDelivery(profile_id=store.id, **delivery))
    for governorate, served, fee in zones:
        session.add(
            StoreDeliveryZone(
                profile_id=store.id, governorate_code=governorate, served=served, fee=fee
            )
        )
    await session.commit()
    assert steps_of(await my_store(api, headers))["delivery"] == (done, False)


async def test_returns_step(api, signup, session, verified_stores):
    headers, user_id, store = await verified_store(signup, verified_stores)
    details = StoreDetails(profile_id=store.id, owner_user_id=user_id)
    session.add(details)
    await session.commit()

    async def returns() -> bool:
        return steps_of(await my_store(api, headers))["returns"][0]

    assert not await returns()
    details.return_policy_code = "exchange_7d"  # a ready rule
    await session.commit()
    assert await returns()
    details.return_policy_code, details.return_policy_text = None, "Échange possible."
    await session.commit()
    assert not await returns()  # its own words, too short
    details.return_policy_text = "Échange sous 3 jours, article non porté, frais à ma charge."
    await session.commit()
    assert await returns()


# ---------- skip the first product ----------


async def test_skip_first_product(api, signup, session, verified_stores):
    headers, user_id, store = await verified_store(signup, verified_stores)
    r = await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert r.status_code == 200, r.text
    assert steps_of(r.json())["first_product"] == (True, True)
    details = await session.get(StoreDetails, store.id, populate_existing=True)
    assert details.owner_user_id == user_id  # the row is made by the skip
    assert details.first_product_skipped_at is not None
    assert details.status == "in_preparation"

    # Twice is the same (one change row).
    r = await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert r.status_code == 200 and steps_of(r.json())["first_product"] == (True, True)
    changes = (
        await session.scalars(
            select(StoreDetailChange).where(StoreDetailChange.profile_id == store.id)
        )
    ).all()
    assert [(c.field, c.old_value, c.changed_by) for c in changes] == [
        ("first_product_skipped_at", None, user_id)
    ]
    assert datetime.fromisoformat(changes[0].new_value) == details.first_product_skipped_at


async def test_skip_keeps_existing_details(api, signup, session, verified_stores):
    headers, user_id, store = await verified_store(signup, verified_stores)
    await ready_details(session, store.id, user_id)
    r = await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert r.status_code == 200
    assert r.json()["profile"]["name"] == "Atelier Lina"
    assert all(done for done, _ in steps_of(r.json()).values())
    assert r.json()["ready_to_open"] is True


async def test_skip_needs_a_verified_store(api, signup, session):
    buyer, _ = await signup(BUYER)
    r = await api.post(f"{API}/me/store/skip-first-product", headers=buyer)
    assert r.status_code == 404 and r.json()["error"]["code"] == "no_store"
    headers, user_id = await page_store(signup)
    r = await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "store_not_verified"
    profile_id = (await challenge_of(session, user_id)).profile_id
    assert await session.get(StoreDetails, profile_id) is None  # nothing written


# ---------- open ----------


async def test_open_errors(api, signup, session):
    buyer, _ = await signup(BUYER)
    r = await api.post(f"{API}/me/store/open", headers=buyer)
    assert r.status_code == 404 and r.json()["error"]["code"] == "no_store"

    headers, user_id = await page_store(signup)
    r = await api.post(f"{API}/me/store/open", headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "store_not_verified"

    challenge = await challenge_of(session, user_id)
    await grant(session, challenge)
    r = await api.post(f"{API}/me/store/open", headers=headers)  # nothing set up yet
    assert r.status_code == 409
    err = r.json()["error"]
    assert err["code"] == "setup_incomplete" and err["missing"] == list(STEP_KEYS)
    assert all(step in err["message"] for step in STEP_KEYS)

    await ready_details(session, challenge.profile_id, user_id)
    r = await api.post(f"{API}/me/store/open", headers=headers)  # the product step is missing
    err = r.json()["error"]
    assert r.status_code == 409 and err["code"] == "setup_incomplete"
    assert err["missing"] == ["first_product"] and "first_product" in err["message"]
    assert "identity" not in err["message"]
    details = await session.get(StoreDetails, challenge.profile_id, populate_existing=True)
    assert details.status == "in_preparation" and details.opened_at is None


async def test_open_a_page_store(api, signup, session):
    headers, user_id = await page_store(signup)
    challenge = await challenge_of(session, user_id)
    await grant(session, challenge)
    await ready_details(session, challenge.profile_id, user_id)
    body = await my_store(api, headers)
    assert body["ready_to_open"] is False  # the product: not done, not skipped
    r = await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert r.json()["ready_to_open"] is True and r.json()["page_url"] is None

    before = datetime.now(UTC)
    r = await api.post(f"{API}/me/store/open", headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "open"
    assert before <= datetime.fromisoformat(body["opened_at"]) <= datetime.now(UTC)
    assert body["page_url"] == f"{base_url()}/stores/atelier-lina"  # its short name, from its name
    assert await my_store(api, headers) == body  # GET says the same

    changes = (
        await session.scalars(
            select(StoreDetailChange)
            .where(StoreDetailChange.profile_id == challenge.profile_id)
            .order_by(StoreDetailChange.created_at, StoreDetailChange.id)
        )
    ).all()
    assert [(c.field, c.old_value, c.new_value) for c in changes][-1] == (
        "status",
        "in_preparation",
        "open",
    )
    assert {c.field for c in changes} == {"first_product_skipped_at", "slug", "status"}
    assert all(c.changed_by == user_id for c in changes)

    r = await api.post(f"{API}/me/store/open", headers=headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "already_open"
    count = len((await session.scalars(select(StoreDetailChange))).all())
    assert count == 3  # the refusal wrote nothing


async def test_open_a_store_born_here(api, signup, session):
    headers, user_id, profile, _ = await here_store(signup, session, verified=True)
    await ready_details(session, profile.id, user_id)
    r = await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert r.status_code == 200
    r = await api.post(f"{API}/me/store/open", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "open"
    assert r.json()["page_url"] == f"{base_url()}/stores/{profile.current_handle}"


async def test_share_qr_once_open(api, signup, session):
    """The open screen's QR code: the store's public page, only once the store is open."""
    buyer, _ = await signup(BUYER)
    r = await api.get(f"{API}/me/store/qr.png", headers=buyer)
    assert r.status_code == 404 and r.json()["error"]["code"] == "no_store"
    assert (await api.get(f"{API}/me/store/qr.png")).status_code == 401

    headers, user_id = await page_store(signup)
    r = await api.get(f"{API}/me/store/qr.png", headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "store_not_verified"

    challenge = await challenge_of(session, user_id)
    await grant(session, challenge)
    r = await api.get(f"{API}/me/store/qr.png", headers=headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "store_not_open"

    await ready_details(session, challenge.profile_id, user_id)
    await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert (await api.post(f"{API}/me/store/open", headers=headers)).status_code == 200
    r = await api.get(f"{API}/me/store/qr.png", headers=headers)
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"
    assert r.content[:8] == b"\x89PNG\r\n\x1a\n"


async def test_lapsed_store_cannot_open(api, signup, session):
    headers, user_id = await page_store(signup)
    challenge = await challenge_of(session, user_id)
    period = await grant(session, challenge)
    await ready_details(session, challenge.profile_id, user_id)
    await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    period.valid_until = datetime.now(UTC) - timedelta(minutes=1)
    await session.commit()
    body = await my_store(api, headers)
    assert body["ready_to_open"] is False  # all four done, but not verified any more
    r = await api.post(f"{API}/me/store/open", headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "store_not_verified"


# ---------- the lock (STO-4): guarantee tests on the existing store actions ----------


async def unverified_store(kind: str, signup, session):
    """(headers, user id, store profile) of a store account that is not verified yet."""
    if kind == "page":
        headers, user_id = await page_store(signup)
        profile = await session.get(Profile, (await challenge_of(session, user_id)).profile_id)
        return headers, user_id, profile
    headers, user_id, profile, _ = await here_store(signup, session, verified=False)
    return headers, user_id, profile


def claim_body(**extra) -> dict:
    return {
        "title": "Parcel refused at the door",
        "incident_date": date.today().isoformat(),
        "text": "The buyer ordered a dress and refused the parcel at delivery without a reason.",
        "evidence_ids": [str(uuid.uuid4())],  # never reached: the lock answers first
        **extra,
    }


@pytest.mark.parametrize("kind", ["page", "here"])
async def test_a_store_not_verified_yet_is_refused_every_store_action(api, signup, session, kind):
    headers, user_id, profile = await unverified_store(kind, signup, session)
    user = await session.get(User, user_id)
    assert user.account_type == "store"
    assert (await my_store(api, headers))["locked_actions"] == LOCKED

    def refused(r, code: str) -> None:
        assert r.status_code == 403, r.text
        assert r.json()["error"]["code"] == code

    # receive_orders: the order book.
    r = await api.post(
        f"{API}/orders",
        json={"buyer_phone": "22 111 111", "items": [{"name": "Robe lin", "unit_price": "45"}]},
        headers=headers,
    )
    refused(r, "store_required")

    # report_buyer: a claim against a buyer.
    r = await api.post(
        f"{API}/claims",
        json=claim_body(direction="seller_to_buyer", target={"type": "phone", "value": OTHER}),
        headers=headers,
    )
    refused(r, "store_required")

    # claim_as_store: a delivery report filed as the store.
    r = await api.post(
        f"{API}/claims",
        json=claim_body(
            direction="to_delivery",
            target={"type": "carrier", "value": "colisexpress"},
            as_store=True,
        ),
        headers=headers,
    )
    refused(r, "store_required")

    # publish_as_store: a store post in the communities.
    session.add(Community(slug="mode", name="Mode"))
    await session.commit()
    post = {"community": "mode", "kind": "store_post", "title": "Nouvelles robes en lin"}
    refused(
        await api.post(
            f"{API}/posts", json={**post, "store_profile_id": str(profile.id)}, headers=headers
        ),
        "not_your_store",
    )
    refused(await api.post(f"{API}/posts", json=post, headers=headers), "store_required")

    # The store's business number.
    r = await api.post(
        f"{API}/stores/{profile.id}/business-phone/start",
        json={"phone": "+216 22 123 456"},
        headers=headers,
    )
    refused(r, "not_store_owner")

    # check_buyer: the phone lookup is NOT refused (any account may look a number up), but a
    # store not verified yet gets the buyer's view only: no buyer report, logged as a seller check.
    r = await api.post(f"{API}/lookup/phone", json={"phone": OTHER}, headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["buyer_report"] is None and body["delivery_agent_report"] is None
    assert body["claims_by_sellers"] is None and body["is_self"] is False
    log = await session.scalar(select(Lookup).where(Lookup.user_id == user_id))
    assert log.purpose == "seller_check" and log.watermark_code is None


@pytest.mark.parametrize("kind", ["page", "here"])
async def test_verification_unlocks_the_buyer_check(api, signup, session, kind):
    """The other side of the lock: once verified (and past the minimum ownership time) the same
    lookup carries the private buyer report."""
    if kind == "page":
        headers, user_id = await page_store(signup)
        await grant(session, await challenge_of(session, user_id), days_ago=30)
    else:
        headers, *_ = await here_store(signup, session, verified=True, days_ago=30)
    assert (await my_store(api, headers))["locked_actions"] == []
    r = await api.post(f"{API}/lookup/phone", json={"phone": OTHER}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["buyer_report"] is not None


async def test_short_names_never_clash(api, signup, session):
    """A store gets its page's short name when it opens and keeps it; two stores never share
    one, and a store born later never takes a name a store already uses."""
    from app.core.crypto import get_crypto
    from app.services.native_store import NativeStoreService

    first, first_id = await page_store(signup)
    challenge = await challenge_of(session, first_id)
    await grant(session, challenge)
    await ready_details(session, challenge.profile_id, first_id)
    await api.post(f"{API}/me/store/skip-first-product", headers=first)
    r = await api.post(f"{API}/me/store/open", headers=first)
    assert r.json()["page_url"].endswith("/stores/atelier-lina")

    # a second store with the same name gets "-2"
    second, raw_id = await signup(
        OTHER, account_type="store", store_url="https://www.instagram.com/atelier.two.demo/"
    )
    second_id = uuid.UUID(raw_id)
    challenge = await challenge_of(session, second_id)
    await grant(session, challenge)
    await ready_details(session, challenge.profile_id, second_id)
    await api.post(f"{API}/me/store/skip-first-product", headers=second)
    r = await api.post(f"{API}/me/store/open", headers=second)
    assert r.json()["page_url"].endswith("/stores/atelier-lina-2")

    # a store born here whose name gives the same short name skips the ones in use (its name
    # itself would be refused as too close; the short names are guarded on their own)
    profile = await NativeStoreService(session, get_crypto())._new_profile("Atelier Lina")
    assert profile.current_handle == "atelier-lina-3"
