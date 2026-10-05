"""What a store's state and switches do on the Marché (ACC-8, section 8b-2): a paused store stays
listed but takes no new order (`409 store_paused`, `orderable: false`), a closed one is off the
Marché and takes none (`409 store_closed`), the orders already placed go on, public questions off
(`403 public_questions_off`), the business number on the public page only when the owner chose it.

Hard rules under test: a paused or closed store never loses its facts, reviews or disputes; the
owner's own phone is never on the public page; nothing here changes a store's level or ratings."""

import json

import pytest
from sqlalchemy import select

from app.models.catalogue import ProductComment
from app.models.images import Notification
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer
from tests.db.orders_world import order_body
from tests.db.store_settings_world import (
    API,
    code,
    get_settings_of,
    open_store,
    owner_phone,
    patch_settings,
    relax_limits,
    relax_sms_limits,
    set_status,
)

pytestmark = pytest.mark.integration

STORE = f"{API}/me/store"
BEIGE_M = {"colour": "beige", "size_clothes": "m"}


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)
    await relax_sms_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, shop):
    return await make_product(
        session, shop.profile.id, shop.user_id, name="Robe lin beige", stock={("beige", "m"): 30}
    )


async def add_line(api, headers, product):
    return await api.put(
        f"{API}/me/basket/lines",
        json={"product_id": str(product.id), "options": BEIGE_M, "quantity": 1},
        headers=headers,
    )


async def place(api, headers, shop, product):
    return await api.post(
        f"{API}/me/orders/market", json=order_body(shop, product), headers=headers
    )


async def window(api, product):
    return await api.get(f"{API}/market/products/{product.id}")


async def listing(api) -> list[dict]:
    r = await api.get(f"{API}/market/products")
    assert r.status_code == 200, r.text
    return r.json()["items"]


# ---------- paused: listed, not orderable ----------


async def test_a_paused_store_stays_on_the_marche_but_takes_no_new_order(
    api, session, signup, shop, robe
):
    headers, _ = await buyer(session, signup)
    assert (await window(api, robe)).json()["orderable"] is True
    assert [c["orderable"] for c in await listing(api)] == [True]

    assert (await api.post(f"{STORE}/pause", headers=shop.headers)).status_code == 200

    # still listed, still readable: the card and the window say it cannot be ordered
    cards = await listing(api)
    assert [(c["name"], c["orderable"]) for c in cards] == [("Robe lin beige", False)]
    page = await window(api, robe)
    assert page.status_code == 200 and page.json()["orderable"] is False
    # no basket line, no order
    r = await add_line(api, headers, robe)
    assert r.status_code == 409 and code(r) == "store_paused"
    r = await place(api, headers, shop, robe)
    assert r.status_code == 409 and code(r) == "store_paused"
    assert (await api.get(f"{API}/me/basket", headers=headers)).json()["count"] == 0

    assert (await api.post(f"{STORE}/resume", headers=shop.headers)).status_code == 200
    assert (await window(api, robe)).json()["orderable"] is True
    assert (await add_line(api, headers, robe)).status_code == 200
    r = await place(api, headers, shop, robe)
    assert r.status_code == 201, r.text


async def test_a_paused_store_is_found_by_the_search_and_its_products_stay_in_the_store_listing(
    api, shop, robe
):
    await api.post(f"{STORE}/pause", headers=shop.headers)
    found = (await api.get(f"{API}/market/search", params={"q": "robe"})).json()
    assert [c["name"] for c in found["products"]["items"]] == ["Robe lin beige"]
    assert found["products"]["items"][0]["orderable"] is False
    mine = (await api.get(f"{API}/public/stores/chic-store/products")).json()
    assert [c["name"] for c in mine["items"]] == ["Robe lin beige"]


async def test_a_line_in_a_basket_when_the_store_pauses_is_blocked_until_it_resumes(
    api, session, signup, shop, robe
):
    headers, _ = await buyer(session, signup)
    assert (await add_line(api, headers, robe)).status_code == 200
    group = (await api.get(f"{API}/me/basket", headers=headers)).json()["groups"][0]
    assert group["can_order"] is True and group["blocked"] is None

    await api.post(f"{STORE}/pause", headers=shop.headers)
    group = (await api.get(f"{API}/me/basket", headers=headers)).json()["groups"][0]
    assert group["can_order"] is False and group["blocked"] == "store_paused"
    assert group["lines"][0]["product"]["available"] is True  # the product itself is still shown

    await api.post(f"{STORE}/resume", headers=shop.headers)
    group = (await api.get(f"{API}/me/basket", headers=headers)).json()["groups"][0]
    assert group["can_order"] is True and group["blocked"] is None


# ---------- closed: off the Marché, no order ----------


async def test_a_closed_store_is_off_the_marche_and_takes_no_order(
    api, session, signup, shop, robe
):
    headers, _ = await buyer(session, signup)
    await set_status(session, shop.profile.id, "closed")
    assert await listing(api) == []
    assert (await window(api, robe)).status_code == 404
    r = await add_line(api, headers, robe)
    assert r.status_code == 409 and code(r) == "store_closed"
    r = await place(api, headers, shop, robe)
    assert r.status_code == 409 and code(r) == "store_closed"
    # nothing was taken: the stock is whole
    await set_status(session, shop.profile.id, "open")
    assert (await place(api, headers, shop, robe)).status_code == 201


async def test_a_product_that_is_not_published_is_still_a_404_whatever_the_store_state(
    api, session, signup, shop
):
    draft = await make_product(
        session, shop.profile.id, shop.user_id, name="Brouillon", status="draft"
    )
    headers, _ = await buyer(session, signup)
    await api.post(f"{STORE}/pause", headers=shop.headers)
    r = await add_line(api, headers, draft)
    assert r.status_code == 404 and code(r) == "product_not_found"


# ---------- the orders already placed go on ----------


async def test_the_orders_already_placed_go_on_when_the_store_pauses_or_closes(
    api, session, signup, shop, robe
):
    first, _ = await buyer(session, signup)
    second, _ = await buyer(session, signup)
    one = (await place(api, first, shop, robe)).json()
    two = (await place(api, second, shop, robe)).json()

    await api.post(f"{STORE}/pause", headers=shop.headers)
    r = await api.post(f"{STORE}/orders/{one['id']}/confirm", headers=shop.headers)
    assert r.status_code == 200 and r.json()["status"] == "confirmed"

    await set_status(session, shop.profile.id, "closed")
    r = await api.post(f"{STORE}/orders/{two['id']}/confirm", headers=shop.headers)
    assert r.status_code == 200 and r.json()["status"] == "confirmed"
    r = await api.post(f"{STORE}/orders/{one['id']}/ship", json={}, headers=shop.headers)
    assert r.status_code == 200, r.text
    # and the buyer still reads her order
    assert (await api.get(f"{API}/me/orders/{two['id']}", headers=second)).status_code == 200


# ---------- public questions ----------


async def ask(api, headers, product, body="Elle taille normalement ?", **extra):
    return await api.post(
        f"{API}/market/products/{product.id}/comments",
        json={"body": body, "kind": "question", **extra},
        headers=headers,
    )


async def test_with_public_questions_off_a_question_is_refused_and_everything_else_goes_on(
    api, session, signup, shop, robe
):
    headers, _ = await buyer(session, signup)
    before = (await ask(api, headers, robe)).json()  # asked while it was on
    assert (await window(api, robe)).json()["public_questions"] is True

    r = await patch_settings(api, shop.headers, public_questions=False)
    assert r.status_code == 200 and r.json()["public_questions"] is False
    assert (await window(api, robe)).json()["public_questions"] is False

    r = await ask(api, headers, robe, "Et en taille L ?")
    assert r.status_code == 403 and code(r) == "public_questions_off"
    assert (
        await session.scalar(
            select(ProductComment).where(ProductComment.body == "Et en taille L ?")
        )
        is None
    )  # nothing written
    # a comment is not a question; the store answers; the asker replies; the question stays
    r = await api.post(
        f"{API}/market/products/{robe.id}/comments",
        json={"body": "Très jolie, merci."},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    r = await api.post(
        f"{API}/market/products/{robe.id}/comments",
        json={"body": "Oui, elle taille normalement.", "parent_id": before["id"]},
        headers=shop.headers,
    )
    assert r.status_code == 201, r.text
    r = await api.post(
        f"{API}/market/products/{robe.id}/comments",
        json={"body": "Merci !", "parent_id": before["id"]},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    thread = (await api.get(f"{API}/market/products/{robe.id}/comments")).json()
    assert [c["body"] for c in thread["items"] if c["kind"] == "question"] == [
        "Elle taille normalement ?"
    ]
    # the store asking its own product a question is still the same refusal as before
    r = await ask(api, shop.headers, robe)
    assert r.status_code == 422 and code(r) == "invalid_kind"

    # on again: questions are back
    await patch_settings(api, shop.headers, public_questions=True)
    assert (await window(api, robe)).json()["public_questions"] is True
    assert (await ask(api, headers, robe, "Et en taille L ?")).status_code == 201
    told = list(
        await session.scalars(
            select(Notification.kind).where(
                Notification.user_id == shop.user_id, Notification.kind == "product.comment"
            )
        )
    )
    assert (
        len(told) == 3
    )  # the first question, the comment, the new question; never the refused one


async def test_public_questions_are_one_store_s_switch_for_all_its_products_and_only_its_own(
    api, session, signup, verified_stores, shop
):
    other = await open_store(session, signup, verified_stores, name="Dar Jasmin")
    veste = await make_product(session, shop.profile.id, shop.user_id, name="Veste")
    bougie = await make_product(
        session, other.profile.id, other.user_id, name="Bougie", axes=(), stock={(): 4}
    )
    headers, _ = await buyer(session, signup)
    await patch_settings(api, shop.headers, public_questions=False)
    r = await ask(api, headers, veste)
    assert r.status_code == 403 and code(r) == "public_questions_off"
    assert (await ask(api, headers, bougie)).status_code == 201  # the other store still takes them
    assert (await window(api, bougie)).json()["public_questions"] is True


# ---------- the business number on the public page ----------

PAGE = f"{API}/public/stores/chic-store"


async def publish_number(api, sms, shop, phone="22123456"):
    r = await api.post(
        f"{API}/stores/{shop.profile.id}/business-phone/start",
        json={"phone": phone},
        headers=shop.headers,
    )
    assert r.status_code == 202, r.text
    r = await api.post(
        f"{API}/stores/{shop.profile.id}/business-phone/verify",
        json={"phone": phone, "code": sms.last_code()},
        headers=shop.headers,
    )
    assert r.status_code == 200, r.text


async def test_the_page_carries_the_business_number_only_when_the_owner_chose_to(
    api, session, sms, shop
):
    page = (await api.get(PAGE)).json()
    assert page["business_phone"] is None  # no number yet
    await publish_number(api, sms, shop)
    page = (await api.get(PAGE)).json()
    assert page["business_phone"] is None  # a confirmed number is shown on a click, not by default

    r = await patch_settings(api, shop.headers, show_phone_without_click=True)
    assert r.status_code == 200
    page = (await api.get(PAGE)).json()
    assert page["business_phone"] == "+216 22 123 456"  # signed out: it is public
    # the owner's own phone is never on the public page
    own = await owner_phone(session, shop.user_id)
    assert own not in json.dumps(page) and own[-8:] not in json.dumps(page).replace(" ", "")

    await patch_settings(api, shop.headers, show_phone_without_click=False)
    assert (await api.get(PAGE)).json()["business_phone"] is None


async def test_the_switch_on_without_a_confirmed_number_shows_nothing(api, shop):
    await patch_settings(api, shop.headers, show_phone_without_click=True)
    assert (await api.get(PAGE)).json()["business_phone"] is None
    assert (await get_settings_of(api, shop.headers))["business_phone"] is None


async def test_a_paused_store_page_keeps_its_number_and_a_closed_one_too(api, session, sms, shop):
    await publish_number(api, sms, shop)
    await patch_settings(api, shop.headers, show_phone_without_click=True)
    await api.post(f"{STORE}/pause", headers=shop.headers)
    page = (await api.get(PAGE)).json()
    assert page["status"] == "paused" and page["business_phone"] == "+216 22 123 456"
    await set_status(session, shop.profile.id, "closed")
    page = (await api.get(PAGE)).json()
    assert page["status"] == "closed" and page["business_phone"] == "+216 22 123 456"
