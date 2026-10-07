"""A store's own settings (ACC-8, section 8b-2, drawing `settings-desktop`): the switches, pick-up
and own delivery as delivery modes, pause / resume, close with an SMS code sent to the owner's own
number, reopen within the window, and the lock (a buyer, a store not verified yet).

Hard rules under test: every route is the verified store owner's; the code of a closing goes to the
owner's own number (never the business number) and a typo in the name does not burn it; a closed
store keeps its facts, reviews and disputes public; every change is logged; the business number
shown in the settings is the store's own, never the owner's phone."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.models.catalogue import Product
from app.models.commerce import BasketLine
from app.models.stores import StoreDelivery, StoreDetails
from app.models.system import AuditLog, Setting
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer
from tests.db.store_settings_world import (
    API,
    changes,
    close_store,
    code,
    get_settings_of,
    open_store,
    owner_phone,
    patch_settings,
    relax_limits,
    relax_sms_limits,
    set_status,
    start_close,
)

pytestmark = pytest.mark.integration

STORE = f"{API}/me/store"
PAGE = f"{API}/public/stores"
PAGE_URL = "https://www.instagram.com/atelier.lina.tn/"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)
    await relax_sms_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


# ---------- what the page shows ----------


async def test_an_open_store_shows_its_state_and_the_default_switches(api, chic):
    out = await get_settings_of(api, chic.headers)
    assert out["profile_id"] == str(chic.profile.id) and out["slug"] == "chic-store"
    assert out["status"] == "open" and out["name"] == "Chic Store"
    assert out["paused_at"] is None and out["closed_at"] is None and out["reopen_until"] is None
    assert out["verification_kind"] == "social"
    assert out["sells"] == []
    assert out["show_phone_without_click"] is False
    assert out["public_questions"] is True and out["daily_summary"] is True
    assert out["pickup"] is False and out["own_delivery"] is False
    assert out["business_phone"] is None


async def test_what_a_store_sells_is_the_categories_of_its_published_products(api, session, chic):
    kw = {"axes": (), "stock": {(): 5}, "type_code": None}
    await make_product(session, chic.profile.id, chic.user_id, name="Robe", **kw)
    await make_product(session, chic.profile.id, chic.user_id, name="Robe 2", **kw)
    await make_product(
        session, chic.profile.id, chic.user_id, name="Ballon", category="sport", **kw
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Brouillon",
        category="books",
        status="draft",
        **kw,
    )
    sells = (await get_settings_of(api, chic.headers))["sells"]
    assert [s["code"] for s in sells] == ["fashion", "sport"]  # drafts do not count
    assert sells[0]["name"] == {"fr": "Fashion", "ar": "الموضة", "en": "Fashion"}


async def test_the_business_number_is_the_stores_own_never_the_owners_phone(
    api, session, sms, chic
):
    assert (await get_settings_of(api, chic.headers))["business_phone"] is None
    r = await api.post(
        f"{API}/stores/{chic.profile.id}/business-phone/start",
        json={"phone": "22123456"},
        headers=chic.headers,
    )
    assert r.status_code == 202, r.text
    r = await api.post(
        f"{API}/stores/{chic.profile.id}/business-phone/verify",
        json={"phone": "22123456", "code": sms.last_code()},
        headers=chic.headers,
    )
    assert r.status_code == 200, r.text
    out = await get_settings_of(api, chic.headers)
    assert out["business_phone"] == "+21622123456"
    assert out["business_phone"] != await owner_phone(session, chic.user_id)


async def test_a_verified_store_without_details_still_has_settings_and_the_first_switch_makes_them(
    api, session, signup, verified_stores
):
    headers, user_id = await buyer(session, signup)
    profile = await verified_stores.add(user_id)
    out = await get_settings_of(api, headers)
    assert out["status"] == "in_preparation" and out["slug"] is None
    assert out["public_questions"] is True and out["daily_summary"] is True
    assert out["name"]  # its handle
    assert await session.get(StoreDetails, profile.id) is None
    r = await patch_settings(api, headers, public_questions=False)
    assert r.status_code == 200 and r.json()["public_questions"] is False
    details = await session.get_one(StoreDetails, profile.id, populate_existing=True)
    assert details.status == "in_preparation" and details.public_questions is False


# ---------- the switches ----------


async def test_the_switches_are_saved_and_logged(api, session, chic):
    r = await patch_settings(
        api,
        chic.headers,
        show_phone_without_click=True,
        public_questions=False,
        daily_summary=False,
    )
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["show_phone_without_click"] is True
    assert out["public_questions"] is False and out["daily_summary"] is False
    assert out == await get_settings_of(api, chic.headers)
    log = {c.field: (c.old_value, c.new_value) for c in await changes(session, chic.profile.id)}
    assert log == {
        "show_phone_without_click": (False, True),
        "public_questions": (True, False),
        "daily_summary": (True, False),
    }
    assert {c.changed_by for c in await changes(session, chic.profile.id)} == {chic.user_id}


async def test_a_switch_left_out_stays_and_the_same_value_logs_nothing(api, session, chic):
    await patch_settings(api, chic.headers, public_questions=False)
    r = await patch_settings(api, chic.headers, daily_summary=False)
    assert r.json()["public_questions"] is False and r.json()["daily_summary"] is False
    before = len(await changes(session, chic.profile.id))
    r = await patch_settings(api, chic.headers, public_questions=False, daily_summary=False)
    assert r.status_code == 200
    assert (await patch_settings(api, chic.headers)).status_code == 200  # nothing sent
    assert len(await changes(session, chic.profile.id)) == before


# ---------- pick-up and own delivery ----------


async def test_pickup_and_own_delivery_are_delivery_modes(api, session, chic):
    r = await patch_settings(api, chic.headers, pickup=True)
    assert r.status_code == 200, r.text
    assert r.json()["pickup"] is True and r.json()["own_delivery"] is False
    r = await patch_settings(api, chic.headers, own_delivery=True)
    assert r.json()["pickup"] is True and r.json()["own_delivery"] is True
    delivery = (await api.get(f"{STORE}/delivery", headers=chic.headers)).json()
    assert delivery["modes"] == ["carrier", "pickup", "own"]  # the carrier stays, the fees too
    assert delivery["fee_plan"] == "flat" and delivery["flat_fee"] == "7.000"

    r = await patch_settings(api, chic.headers, pickup=False)
    assert r.json()["pickup"] is False and r.json()["own_delivery"] is True
    row = await session.get_one(StoreDelivery, chic.profile.id, populate_existing=True)
    assert row.mode_codes == ["carrier", "own"]
    log = await changes(session, chic.profile.id, "delivery.modes")
    assert [(c.old_value, c.new_value) for c in log] == [
        (["carrier"], ["carrier", "pickup"]),
        (["carrier", "pickup"], ["carrier", "pickup", "own"]),
        (["carrier", "pickup", "own"], ["carrier", "own"]),
    ]


async def test_a_delivery_mode_needs_the_delivery_set_up_first(
    api, session, signup, verified_stores
):
    shop = await open_store(session, signup, verified_stores, name="Sans livraison", delivery=False)
    for body in (
        {"pickup": True},
        {"own_delivery": False},
        {"pickup": True, "daily_summary": False},
    ):
        r = await patch_settings(api, shop.headers, **body)
        assert r.status_code == 409 and code(r) == "delivery_not_set", body
    out = await get_settings_of(api, shop.headers)  # nothing of the refused request was saved
    assert out["daily_summary"] is True and out["pickup"] is False
    assert await changes(session, shop.profile.id) == []
    assert (await patch_settings(api, shop.headers, daily_summary=False)).status_code == 200


# ---------- pause and resume ----------


async def test_a_store_pauses_and_resumes(api, session, chic):
    r = await api.post(f"{STORE}/pause", headers=chic.headers)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["status"] == "paused" and out["paused_at"] is not None
    assert out["closed_at"] is None
    assert out == await get_settings_of(api, chic.headers)

    r = await api.post(f"{STORE}/pause", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_not_open"

    r = await api.post(f"{STORE}/resume", headers=chic.headers)
    assert r.status_code == 200 and r.json()["status"] == "open"
    assert r.json()["paused_at"] is None
    r = await api.post(f"{STORE}/resume", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_not_paused"
    log = await changes(session, chic.profile.id, "status")
    assert [(c.old_value, c.new_value) for c in log] == [("open", "paused"), ("paused", "open")]


@pytest.mark.parametrize("status", ["in_preparation", "closed"])
async def test_only_an_open_store_can_be_paused(api, session, chic, status):
    await set_status(session, chic.profile.id, status, closed_at=datetime.now(UTC))
    r = await api.post(f"{STORE}/pause", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_not_open"
    r = await api.post(f"{STORE}/resume", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_not_paused"


async def test_the_opening_route_does_not_reopen_a_closed_or_paused_store(api, session, chic):
    await set_status(session, chic.profile.id, "paused", paused_at=datetime.now(UTC))
    r = await api.post(f"{STORE}/open", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "already_open"
    await set_status(session, chic.profile.id, "closed", closed_at=datetime.now(UTC))
    r = await api.post(f"{STORE}/open", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_closed"
    assert (await get_settings_of(api, chic.headers))["status"] == "closed"


# ---------- closing ----------


async def test_closing_takes_the_name_and_the_code_texted_to_the_owners_own_number(
    api, session, sms, chic
):
    await patch_settings(api, chic.headers, own_delivery=True)
    r = await start_close(api, chic.headers)
    assert r.status_code == 200, r.text
    started = r.json()
    assert sms.sent[-1][0] == await owner_phone(session, chic.user_id)  # her own number

    sent = len(sms.sent)
    wrong = await api.post(
        f"{STORE}/close",
        json={"challenge_id": started["challenge_id"], "code": sms.last_code(), "name": "Autre"},
        headers=chic.headers,
    )
    assert wrong.status_code == 422 and code(wrong) == "name_mismatch"
    assert (await get_settings_of(api, chic.headers))["status"] == "open"

    # the typo did not burn the code; case and spaces do not matter in the name
    r = await api.post(
        f"{STORE}/close",
        json={
            "challenge_id": started["challenge_id"],
            "code": sms.last_code(),
            "name": "  chic   STORE ",
        },
        headers=chic.headers,
    )
    assert r.status_code == 200, r.text
    assert len(sms.sent) == sent  # no second text
    out = r.json()
    assert out["status"] == "closed" and out["closed_at"] is not None
    closed_at = datetime.fromisoformat(out["closed_at"])
    assert datetime.fromisoformat(out["reopen_until"]) == closed_at + timedelta(days=30)
    assert out == await get_settings_of(api, chic.headers)
    log = await changes(session, chic.profile.id, "status")
    assert [(c.old_value, c.new_value) for c in log] == [("open", "closed")]
    audit = list(await session.scalars(select(AuditLog).where(AuditLog.action == "store.closed")))
    assert [(a.actor_id, a.target_id) for a in audit] == [(chic.user_id, str(chic.profile.id))]
    # the settings it had stay as they were
    assert out["own_delivery"] is True


async def test_a_paused_store_can_be_closed(api, sms, chic):
    await api.post(f"{STORE}/pause", headers=chic.headers)
    r = await close_store(api, sms, chic.headers)
    assert r.status_code == 200 and r.json()["status"] == "closed"
    assert r.json()["paused_at"] is None


async def test_a_wrong_code_is_refused_and_the_store_stays_open(api, sms, chic):
    started = (await start_close(api, chic.headers)).json()
    typed = sms.last_code()
    wrong = "000000" if typed != "000000" else "111111"
    body = {"challenge_id": started["challenge_id"], "code": wrong, "name": "Chic Store"}
    r = await api.post(f"{STORE}/close", json=body, headers=chic.headers)
    assert r.status_code == 401 and code(r) == "otp_invalid"
    assert (await get_settings_of(api, chic.headers))["status"] == "open"
    r = await api.post(f"{STORE}/close", json={**body, "code": typed}, headers=chic.headers)
    assert r.status_code == 200 and r.json()["status"] == "closed"


async def test_too_many_wrong_codes_lock_it(api, sms, chic):
    started = (await start_close(api, chic.headers)).json()
    typed = sms.last_code()
    wrong = "000000" if typed != "000000" else "111111"
    body = {"challenge_id": started["challenge_id"], "code": wrong, "name": "Chic Store"}
    for _ in range(get_settings().otp_max_attempts):
        assert (
            await api.post(f"{STORE}/close", json=body, headers=chic.headers)
        ).status_code == 401
    r = await api.post(f"{STORE}/close", json={**body, "code": typed}, headers=chic.headers)
    assert r.status_code == 401 and code(r) == "otp_locked"
    assert (await get_settings_of(api, chic.headers))["status"] == "open"


async def test_a_code_only_closes_for_its_own_challenge(
    api, session, signup, verified_stores, sms, chic
):
    other = await open_store(session, signup, verified_stores, name="Autre Store")
    mine = (await start_close(api, chic.headers)).json()
    code_of_chic = sms.last_code()
    theirs = (await start_close(api, other.headers)).json()
    # her challenge in another owner's hands: refused as a stranger's
    r = await api.post(
        f"{STORE}/close",
        json={"challenge_id": mine["challenge_id"], "code": code_of_chic, "name": "Autre Store"},
        headers=other.headers,
    )
    assert r.status_code == 401 and code(r) == "otp_invalid"
    # a challenge that never existed
    r = await api.post(
        f"{STORE}/close",
        json={
            "challenge_id": "00000000-0000-4000-8000-000000000000",
            "code": code_of_chic,
            "name": "Chic Store",
        },
        headers=chic.headers,
    )
    assert r.status_code == 401 and code(r) == "otp_invalid"
    # a newer code replaces the older one: only the newest challenge works
    newer = (await start_close(api, chic.headers)).json()
    r = await api.post(
        f"{STORE}/close",
        json={"challenge_id": mine["challenge_id"], "code": code_of_chic, "name": "Chic Store"},
        headers=chic.headers,
    )
    assert r.status_code == 401 and code(r) == "otp_invalid"
    r = await api.post(
        f"{STORE}/close",
        json={"challenge_id": newer["challenge_id"], "code": sms.last_code(), "name": "Chic Store"},
        headers=chic.headers,
    )
    assert r.status_code == 200
    assert theirs["challenge_id"] != newer["challenge_id"]
    assert (await get_settings_of(api, other.headers))["status"] == "open"


@pytest.mark.parametrize(
    ("status", "expected"), [("closed", "store_closed"), ("in_preparation", "store_not_open")]
)
async def test_a_store_that_is_not_open_or_paused_cannot_ask_to_close(
    api, session, sms, chic, status, expected
):
    await set_status(session, chic.profile.id, status, closed_at=datetime.now(UTC))
    sent = len(sms.sent)
    r = await start_close(api, chic.headers)
    assert r.status_code == 409 and code(r) == expected
    assert len(sms.sent) == sent  # nothing texted for nothing
    r = await api.post(
        f"{STORE}/close",
        json={
            "challenge_id": "00000000-0000-4000-8000-000000000000",
            "code": "123456",
            "name": "Chic Store",
        },
        headers=chic.headers,
    )
    assert r.status_code == 409 and code(r) == expected


async def test_closing_takes_its_products_off_the_marche_and_leaves_them_in_the_baskets(
    api, session, sms, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Dar Jasmin")
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    bougie = await make_product(
        session, other.profile.id, other.user_id, name="Bougie", axes=(), stock={(): 4}
    )
    headers, user_id = await buyer(session, signup)
    session.add_all(
        [
            BasketLine(
                user_id=user_id,
                product_id=robe.id,
                options={"colour": "beige", "size_clothes": "m"},
                quantity=1,
            ),
            BasketLine(user_id=user_id, product_id=bougie.id, options=None, quantity=1),
        ]
    )
    await session.commit()
    assert (await api.get(f"{API}/market/products/{robe.id}")).status_code == 200

    assert (await close_store(api, sms, chic.headers)).status_code == 200

    assert (await api.get(f"{API}/market/products/{robe.id}")).status_code == 404
    listed = (await api.get(f"{API}/market/products")).json()["items"]
    assert [c["name"] for c in listed] == ["Bougie"]
    lines = list(await session.scalars(select(BasketLine).where(BasketLine.user_id == user_id)))
    assert all(line.removed_at is None for line in lines)  # F4: both lines stay
    product = await session.get_one(Product, robe.id, populate_existing=True)
    assert product.status == "published"  # nothing of the product itself changed
    # the closed store's product shows as "plus en vente": it cannot be ordered, she can remove it
    basket = (await api.get(f"{API}/me/basket", headers=headers)).json()
    by_name = {g["store"]["name"]: g for g in basket["groups"]}
    assert set(by_name) == {"Chic Store", "Dar Jasmin"}
    closed, open_ = by_name["Chic Store"], by_name["Dar Jasmin"]
    [line] = closed["lines"]
    assert line["product"]["available"] is False
    assert line["product"]["unavailable_reason"] == "store_closed"
    assert line["in_stock"] is False
    assert (closed["can_order"], closed["blocked"]) == (False, "store_closed")
    assert open_["lines"][0]["product"]["unavailable_reason"] is None
    assert open_["blocked"] != "store_closed"
    r = await api.delete(f"{API}/me/basket/lines/{line['id']}", headers=headers)
    assert r.status_code == 200, r.text
    assert [g["store"]["name"] for g in r.json()["groups"]] == ["Dar Jasmin"]


# ---------- reopening ----------


async def test_a_closed_store_reopens_within_the_window(api, session, sms, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    await close_store(api, sms, chic.headers)
    assert (await api.get(f"{API}/market/products/{robe.id}")).status_code == 404
    r = await api.post(f"{STORE}/reopen", headers=chic.headers)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["status"] == "open" and out["closed_at"] is None and out["reopen_until"] is None
    # its products are back as they were
    assert (await api.get(f"{API}/market/products/{robe.id}")).status_code == 200
    log = await changes(session, chic.profile.id, "status")
    assert [(c.old_value, c.new_value) for c in log] == [("open", "closed"), ("closed", "open")]
    audit = list(await session.scalars(select(AuditLog).where(AuditLog.action == "store.reopened")))
    assert len(audit) == 1
    r = await api.post(f"{STORE}/reopen", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_not_closed"


async def test_the_window_to_reopen_is_30_days_and_a_setting(api, session, chic):
    now = datetime.now(UTC)
    await set_status(session, chic.profile.id, "closed", closed_at=now - timedelta(days=29))
    assert (await get_settings_of(api, chic.headers))["reopen_until"] is not None
    await set_status(session, chic.profile.id, "closed", closed_at=now - timedelta(days=31))
    r = await api.post(f"{STORE}/reopen", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "reopen_window_over"
    assert (await get_settings_of(api, chic.headers))["status"] == "closed"
    session.add(Setting(key="store_reopen_days", value=60))
    await session.commit()
    r = await api.post(f"{STORE}/reopen", headers=chic.headers)
    assert r.status_code == 200 and r.json()["status"] == "open"


async def test_only_a_closed_store_reopens(api, chic):
    r = await api.post(f"{STORE}/reopen", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_not_closed"
    await api.post(f"{STORE}/pause", headers=chic.headers)
    r = await api.post(f"{STORE}/reopen", headers=chic.headers)
    assert r.status_code == 409 and code(r) == "store_not_closed"


# ---------- the lock ----------

ROUTES = [
    ("get", "/settings", None),
    ("patch", "/settings", {"daily_summary": False}),
    ("post", "/pause", None),
    ("post", "/resume", None),
    ("post", "/close/start", None),
    (
        "post",
        "/close",
        {"challenge_id": "00000000-0000-4000-8000-000000000000", "code": "123456", "name": "X"},
    ),
    ("post", "/reopen", None),
]


@pytest.mark.parametrize(("method", "path", "body"), ROUTES)
async def test_a_buyer_has_no_store_settings(api, session, signup, method, path, body):
    headers, _ = await buyer(session, signup)
    r = await getattr(api, method)(
        f"{STORE}{path}", headers=headers, **({"json": body} if body else {})
    )
    assert r.status_code == 404 and code(r) == "no_store"


@pytest.mark.parametrize(("method", "path", "body"), ROUTES)
async def test_a_store_not_verified_yet_has_a_buyers_rights_only(
    api, signup, sms, method, path, body
):
    headers, _ = await signup("22300002", account_type="store", store_url=PAGE_URL)
    sent = len(sms.sent)
    r = await getattr(api, method)(
        f"{STORE}{path}", headers=headers, **({"json": body} if body else {})
    )
    assert r.status_code == 403 and code(r) == "store_not_verified"
    assert len(sms.sent) == sent


async def test_the_routes_need_a_signed_in_account(api):
    for method, path, body in ROUTES:
        r = await getattr(api, method)(f"{STORE}{path}", **({"json": body} if body else {}))
        assert r.status_code == 401, path
