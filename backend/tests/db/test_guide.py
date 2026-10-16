"""The guide "Premiers pas" (docs/contracts/guide.md section 1): `GET /me/guide`, `PUT /me/guide`.

The rules under test: the track comes from the account (buyer, a store not verified yet of either
kind, a verified store, and its public page's slug only while it has one); every action; when the
guide opens by itself (new, "Plus tard" in the same sign-in or in a new one, the "Plus tard" limit,
staff, the setting off, a guide under way, a store verified after the guide was finished: once);
the app's keys; a suspended account; reading never writes; the demo seed's `--guide-seen`."""

import uuid

import pytest
from sqlalchemy import func, select, update

from app.core.errors import ValidationFailedError
from app.demo.seed import mark_guide_seen
from app.models.home import UserGuide
from app.models.stores import StoreDetails
from app.models.system import Setting
from app.models.users import User
from app.services.guide.service import guide_act
from app.services.settings import DEFAULTS
from tests.db.test_moderation import staff
from tests.db.test_native_store import born_here, verified_native
from tests.signup_flow import SIGNUP_PASSWORD, bearer

API = "/api/v1"
GUIDE = f"{API}/me/guide"
BUYER, STORE, OTHER, MOD = "22 700 101", "23 700 102", "24 700 103", "20 700 104"
STORE_URL = "https://www.instagram.com/guide_corner_tn/"


async def guide(api, headers) -> dict:
    r = await api.get(GUIDE, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def act(api, headers, action: str, **keys) -> dict:
    r = await api.put(GUIDE, json={"action": action, **keys}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def row_of(session, user_id) -> UserGuide | None:
    return await session.scalar(
        select(UserGuide)
        .where(UserGuide.user_id == uuid.UUID(str(user_id)))
        .execution_options(populate_existing=True)
    )


async def rows(session) -> int:
    return await session.scalar(select(func.count()).select_from(UserGuide))


async def login(api, phone: str) -> dict:
    """A new sign-in (its own family of refresh tokens), by password: no SMS limit."""
    r = await api.post(f"{API}/auth/login", json={"identifier": phone, "password": SIGNUP_PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()


# ---------- the track ----------


async def test_signed_out_gets_401(api):
    assert (await api.get(GUIDE)).status_code == 401
    assert (await api.put(GUIDE, json={"action": "start"})).status_code == 401


async def test_a_new_buyer_gets_the_welcome_and_reading_writes_nothing(api, signup, session):
    headers, _ = await signup(BUYER)
    assert await guide(api, headers) == {
        "status": "new",
        "track": "buyer",
        "store_kind": None,
        "store_slug": None,
        "chapter": None,
        "step": None,
        "chapters_done": [],
        "later_count": 0,
        "later_max": 3,
        "auto_open": True,
        "open_reason": "first",
    }
    await guide(api, headers)
    assert await rows(session) == 0  # no row until the first action


async def test_a_store_not_verified_yet_of_each_kind(api, signup, sms):
    social, _ = await signup(STORE, account_type="store", store_url=STORE_URL)
    body = await guide(api, social)
    assert (body["track"], body["store_kind"], body["store_slug"]) == (
        "store_pending",
        "social",
        None,
    )
    assert body["open_reason"] == "first"

    native = bearer(await born_here(api, sms, OTHER, "Atelier Guide"))
    body = await guide(api, native)
    assert (body["track"], body["store_kind"], body["store_slug"]) == (
        "store_pending",
        "native",
        None,
    )


async def test_a_verified_store_and_its_public_page(api, signup, session, verified_stores):
    headers, user_id = await signup(STORE, account_type="store", store_url=STORE_URL)
    profile = await verified_stores.add(user_id)
    body = await guide(api, headers)
    assert (body["track"], body["store_kind"], body["store_slug"]) == ("store", "social", None)

    details = StoreDetails(
        profile_id=profile.id,
        owner_user_id=uuid.UUID(user_id),
        slug="guide-corner",
        name="Guide Corner",
        status="in_preparation",
    )
    session.add(details)
    await session.commit()
    assert (await guide(api, headers))["store_slug"] is None  # no page while in preparation
    for status in ("open", "paused", "closed"):
        details.status = status
        await session.commit()
        assert (await guide(api, headers))["store_slug"] == "guide-corner", status


async def test_a_verified_store_born_here(api, sms, session, mail):
    body = await verified_native(api, sms, session, mail, OTHER, "Atelier Guide")
    headers = bearer(body)
    out = await guide(api, headers)
    assert (out["track"], out["store_kind"], out["store_slug"]) == ("store", "native", None)
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.owner_user_id == uuid.UUID(body["user_id"]))
        .values(status="open")
    )
    await session.commit()
    assert (await guide(api, headers))["store_slug"] == "atelier-guide"


# ---------- the actions ----------


async def test_start_step_chapter_done_finish_restart(api, signup, session):
    headers, user_id = await signup(BUYER)
    out = await act(api, headers, "start")
    assert (out["status"], out["chapter"], out["step"]) == ("active", "essentials", None)
    # under way in this sign-in: nothing opens by itself (the app shows it)
    assert (out["auto_open"], out["open_reason"]) == (False, None)
    row = await row_of(session, user_id)
    started = row.started_at
    assert started is not None and row.track == "buyer"

    out = await act(api, headers, "start", chapter="shop", step="market")
    assert (out["chapter"], out["step"]) == ("shop", "market")
    assert (await row_of(session, user_id)).started_at == started  # set once

    out = await act(api, headers, "step", chapter="essentials", step="claim")
    assert (out["status"], out["chapter"], out["step"]) == ("active", "essentials", "claim")

    await act(api, headers, "chapter_done", chapter="essentials")
    out = await act(api, headers, "chapter_done", chapter="essentials")
    assert out["chapters_done"] == ["essentials"]  # once
    out = await act(api, headers, "chapter_done", chapter="shop")
    assert out["chapters_done"] == ["essentials", "shop"]

    out = await act(api, headers, "finish")
    assert (out["status"], out["auto_open"], out["open_reason"]) == ("finished", False, None)
    assert (await row_of(session, user_id)).finished_at is not None

    await act(api, headers, "later")
    out = await act(api, headers, "restart")
    assert (out["status"], out["chapter"], out["step"], out["chapters_done"]) == (
        "active",
        "essentials",
        None,
        [],
    )
    assert out["later_count"] == 1  # kept
    assert out["open_reason"] is None  # the same sign-in


async def test_dismiss_never_opens_again(api, signup, session):
    headers, user_id = await signup(BUYER)
    out = await act(api, headers, "dismiss")
    assert (out["status"], out["auto_open"], out["open_reason"]) == ("dismissed", False, None)
    first = (await row_of(session, user_id)).dismissed_at
    assert first is not None
    await act(api, headers, "dismiss")
    assert (await row_of(session, user_id)).dismissed_at == first
    again, _ = await signup(BUYER)  # a new sign-in
    assert (await guide(api, again))["auto_open"] is False
    # Asked for from the menu, it still works.
    assert (await act(api, again, "restart"))["status"] == "active"


async def test_chapter_done_first_keeps_the_guide_new(api, signup):
    headers, _ = await signup(BUYER)
    out = await act(api, headers, "chapter_done", chapter="community")
    assert (out["status"], out["chapters_done"], out["open_reason"]) == (
        "new",
        ["community"],
        "first",
    )


# ---------- "Plus tard" and the sign-in ----------


async def test_later_comes_back_at_the_next_sign_in_not_in_this_one(api, signup):
    await signup(BUYER)
    first = await login(api, BUYER)
    out = await act(api, bearer(first), "later")
    assert (out["status"], out["later_count"], out["auto_open"]) == ("later", 1, False)
    assert (await guide(api, bearer(first)))["auto_open"] is False

    # The same sign-in after its tokens rotated: still not.
    r = await api.post(f"{API}/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200, r.text
    assert (await guide(api, bearer(r.json())))["auto_open"] is False

    second = await login(api, BUYER)
    out = await guide(api, bearer(second))
    assert (out["auto_open"], out["open_reason"], out["later_count"]) == (True, "later", 1)


async def test_a_guide_left_half_way_offers_resume_at_the_next_sign_in_only(api, signup):
    await signup(BUYER)
    first = await login(api, BUYER)
    await act(api, bearer(first), "step", chapter="essentials", step="feed")
    # the same sign-in, even after its tokens rotated: no "Reprendre" at every page load
    assert (await guide(api, bearer(first)))["auto_open"] is False
    r = await api.post(f"{API}/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200, r.text
    assert (await guide(api, bearer(r.json())))["auto_open"] is False
    # another sign-in: "Reprendre" at the step reached
    second = await login(api, BUYER)
    out = await guide(api, bearer(second))
    assert (out["auto_open"], out["open_reason"], out["step"]) == (True, "resume", "feed")


async def test_later_counts_once_per_sign_in_and_stops_at_the_limit(api, signup):
    await signup(BUYER)
    headers = bearer(await login(api, BUYER))
    await act(api, headers, "later")
    assert (await act(api, headers, "later"))["later_count"] == 1  # a double send
    for n in (2, 3):
        headers = bearer(await login(api, BUYER))
        assert (await guide(api, headers))["open_reason"] == "later"
        assert (await act(api, headers, "later"))["later_count"] == n
    headers = bearer(await login(api, BUYER))
    out = await guide(api, headers)
    assert (out["status"], out["later_count"], out["later_max"]) == ("later", 3, 3)
    assert (out["auto_open"], out["open_reason"]) == (False, None)


async def test_the_later_limit_is_a_setting(api, signup, session):
    session.add(Setting(key="guide_later_max", value=1))
    await session.commit()
    await signup(BUYER)
    await act(api, bearer(await login(api, BUYER)), "later")
    out = await guide(api, bearer(await login(api, BUYER)))
    assert (out["later_max"], out["auto_open"]) == (1, False)


# ---------- who it opens for ----------


async def test_staff_never_get_it_by_themselves(api, signup, session):
    headers, _ = await staff(signup, session, MOD)
    out = await guide(api, headers)
    assert (out["status"], out["track"], out["auto_open"], out["open_reason"]) == (
        "new",
        "buyer",
        False,
        None,
    )
    assert (await act(api, headers, "start"))["status"] == "active"  # from the menu
    assert (await guide(api, headers))["auto_open"] is False


async def test_the_setting_off_opens_nothing(api, signup, session):
    headers, _ = await signup(BUYER)
    session.add(Setting(key="guide_auto_start", value=False))
    await session.commit()
    out = await guide(api, headers)
    assert (out["status"], out["auto_open"], out["open_reason"]) == ("new", False, None)
    await act(api, headers, "start")
    assert (await guide(api, headers))["auto_open"] is False


async def test_a_store_verified_after_the_guide_gets_its_chapter_once(api, signup, verified_stores):
    headers, user_id = await signup(STORE, account_type="store", store_url=STORE_URL)
    await act(api, headers, "start")
    out = await act(api, headers, "finish")
    assert (out["track"], out["auto_open"]) == ("store_pending", False)

    await verified_stores.add(user_id)
    out = await guide(api, headers)
    assert (out["status"], out["track"], out["auto_open"], out["open_reason"]) == (
        "finished",
        "store",
        True,
        "track_changed",
    )
    out = await act(api, headers, "start", chapter="essentials")
    assert out["open_reason"] is None  # under way in this sign-in
    out = await act(api, headers, "finish")
    assert (out["auto_open"], out["open_reason"]) == (False, None)  # once


async def test_a_dismissed_guide_stays_closed_when_the_store_is_verified(
    api, signup, verified_stores
):
    headers, user_id = await signup(STORE, account_type="store", store_url=STORE_URL)
    await act(api, headers, "dismiss")
    await verified_stores.add(user_id)
    out = await guide(api, headers)
    assert (out["track"], out["auto_open"]) == ("store", False)


async def test_a_suspended_account_keeps_its_guide(api, signup, session):
    headers, user_id = await signup(BUYER)
    await session.execute(update(User).where(User.id == user_id).values(status="suspended"))
    await session.commit()
    assert (await guide(api, headers))["open_reason"] == "first"
    assert (await act(api, headers, "later"))["status"] == "later"


# ---------- the app's keys ----------


BAD_BODIES = [
    {},
    {"action": "open"},
    {"action": "step"},
    {"action": "step", "chapter": "essentials"},
    {"action": "step", "step": "check"},
    {"action": "chapter_done"},
    {"action": "start", "chapter": "Essentials"},
    {"action": "start", "chapter": "my-chapter"},
    {"action": "start", "chapter": ""},
    {"action": "start", "chapter": "a" * 33},
    {"action": "step", "chapter": "essentials", "step": "verify-store"},
    {"action": "step", "chapter": "essentials", "step": "step1"},
    {"action": "step", "chapter": "essentials", "step": "a" * 49},
]


async def test_keys_are_the_apps(api, signup, session):
    headers, _ = await signup(BUYER)
    for body in BAD_BODIES:
        r = await api.put(GUIDE, json=body, headers=headers)
        assert r.status_code == 422, (body, r.text)
        assert r.json()["error"]["code"] == "invalid_input", body
    assert await rows(session) == 0


async def test_key_limits_are_accepted(api, signup):
    headers, _ = await signup(BUYER)
    out = await act(api, headers, "step", chapter="a" * 32, step="verifyStore" + "x" * 37)
    assert (len(out["chapter"]), len(out["step"])) == (32, 48)


async def test_the_service_checks_the_keys_too(signup, session):
    _, user_id = await signup(BUYER)
    user = await session.get(User, uuid.UUID(user_id))
    with pytest.raises(ValidationFailedError):
        await guide_act(session, user, uuid.uuid4(), "start", chapter="essentials\n")
    with pytest.raises(ValidationFailedError):
        await guide_act(session, user, uuid.uuid4(), "jump")


# ---------- settings and the demo seed ----------


def test_settings_have_defaults():
    assert DEFAULTS["guide_auto_start"] is True
    assert DEFAULTS["guide_later_max"] == 3


async def test_guide_seen_closes_the_guide_of_every_account(api, signup, session):
    a, _ = await signup(BUYER)
    b, _ = await signup(STORE, account_type="store", store_url=STORE_URL)
    await act(api, a, "start")  # an existing row is left as it is
    assert await mark_guide_seen(session) == 1
    await session.commit()
    assert await mark_guide_seen(session) == 0
    await session.commit()
    assert (await guide(api, a))["status"] == "active"
    out = await guide(api, b)
    assert (out["status"], out["auto_open"]) == ("dismissed", False)
