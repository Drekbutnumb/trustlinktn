"""Section 9c, A1: a product's delivery terms (the product window's "Livraison"): the preparation
delay from the lookup, free delivery, exchange, the store's own delivery and pick-up for one
product. The store writes them, the Marché reads them resolved against the store's modes, and the
checkout follows them: free delivery for every line means no fee, a mode a line says no to is not
offered."""

import uuid

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.stores import StoreDelivery
from app.models.system import Setting
from app.services.catalogue.cards import excerpt_of
from tests.db.catalogue_api import PRODUCTS, draft, err, get_product, patch
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, open_store, relax_limits
from tests.db.orders_world import order_body, put_order, unlock

pytestmark = pytest.mark.integration

LARGE = {"colour": "beige", "size_clothes": "l"}


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def set_modes(session, shop, modes: list[str]) -> None:
    await session.execute(
        update(StoreDelivery)
        .where(StoreDelivery.profile_id == shop.profile.id)
        .values(mode_codes=modes)
    )
    await session.commit()


# ---------- the lookup ----------


async def test_the_catalogue_reference_lists_the_preparation_delays(api):
    r = await api.get(f"{API}/reference/catalogue")
    assert r.status_code == 200
    delays = r.json()["preparation_delays"]
    assert [d["code"] for d in delays] == ["h24", "h48", "h72", "made_to_order"]
    assert [d["hours"] for d in delays] == [24, 48, 72, None]
    assert delays[3]["name"] == {"fr": "Sur commande", "ar": "حسب الطلب", "en": "Made to order"}


# ---------- the store writes them ----------


async def test_a_new_product_starts_with_the_default_terms(api, chic):
    product = await draft(api, chic.headers)
    assert product["preparation_code"] == "h24"
    assert product["free_delivery"] is False and product["exchange"] is False
    assert product["own_delivery"] is None and product["shop_pickup"] is None


async def test_the_terms_are_saved_and_read_back(api, session, chic):
    await set_modes(session, chic, ["carrier", "own", "pickup"])
    product = await draft(
        api,
        chic.headers,
        preparation_code="h72",
        free_delivery=True,
        exchange=True,
        own_delivery=True,
    )
    assert product["preparation_code"] == "h72" and product["free_delivery"] is True
    assert product["exchange"] is True and product["own_delivery"] is True
    assert product["shop_pickup"] is None

    r = await patch(api, chic.headers, product["id"], shop_pickup=False, own_delivery=None)
    assert r.status_code == 200, r.text
    again = await get_product(api, chic.headers, product["id"])
    assert again["shop_pickup"] is False and again["own_delivery"] is None
    assert again["preparation_code"] == "h72"  # not sent: not changed

    # null goes back to the defaults
    r = await patch(
        api, chic.headers, product["id"], preparation_code=None, free_delivery=None, exchange=None
    )
    assert r.status_code == 200, r.text
    back = r.json()
    assert (back["preparation_code"], back["free_delivery"], back["exchange"]) == (
        "h24",
        False,
        False,
    )


async def test_an_unknown_preparation_delay_is_refused(api, chic):
    product = await draft(api, chic.headers)
    for wrong in ("h96", "H24", "", "made-to-order"):
        r = await patch(api, chic.headers, product["id"], preparation_code=wrong)
        assert r.status_code == 422, wrong
        assert err(r)["code"] == "preparation_invalid" and err(r)["field"] == "preparation_code"
    r = await api.post(
        PRODUCTS, json={"category_code": "fashion", "preparation_code": "h96"}, headers=chic.headers
    )
    assert r.status_code == 422 and err(r)["code"] == "preparation_invalid"


async def test_a_mode_the_store_does_not_offer_cannot_be_said_yes_to(api, session, chic):
    # the store only has a carrier
    product = await draft(api, chic.headers)
    for field, mode in (("own_delivery", "own"), ("shop_pickup", "pickup")):
        r = await patch(api, chic.headers, product["id"], **{field: True})
        assert r.status_code == 409, field
        assert err(r)["code"] == "delivery_mode_off"
        assert err(r)["field"] == field and err(r)["mode"] == mode
    # nothing was written by the refused calls
    again = await get_product(api, chic.headers, product["id"])
    assert again["own_delivery"] is None and again["shop_pickup"] is None
    # "no" and "as the store" are always fine
    r = await patch(api, chic.headers, product["id"], own_delivery=False, shop_pickup=None)
    assert r.status_code == 200, r.text
    # one refused field refuses the whole call
    r = await patch(api, chic.headers, product["id"], preparation_code="h48", own_delivery=True)
    assert r.status_code == 409
    assert (await get_product(api, chic.headers, product["id"]))["preparation_code"] == "h24"
    # once the store turns the mode on, it works
    await set_modes(session, chic, ["carrier", "own"])
    r = await patch(api, chic.headers, product["id"], own_delivery=True)
    assert r.status_code == 200 and r.json()["own_delivery"] is True


# ---------- the Marché reads them ----------


async def test_the_product_and_its_cards_carry_the_terms_resolved_against_the_store(
    api, session, chic
):
    await set_modes(session, chic, ["carrier", "own", "pickup"])
    plain = await make_product(session, chic.profile.id, chic.user_id, name="Robe simple")
    special = await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Robe sur mesure",
        preparation_code="made_to_order",
        free_delivery=True,
        exchange=True,
        own_delivery=False,
        shop_pickup=True,
    )
    r = await api.get(f"{API}/market/products/{special.id}")
    assert r.status_code == 200, r.text
    assert r.json()["terms"] == {
        "preparation": {
            "code": "made_to_order",
            "hours": None,
            "name": {"fr": "Sur commande", "ar": "حسب الطلب", "en": "Made to order"},
        },
        "free_delivery": True,
        "exchange": True,
        "exchange_days": 7,
        "own_delivery": False,  # the product says no
        "shop_pickup": True,
    }
    r = await api.get(f"{API}/market/products/{plain.id}")
    terms = r.json()["terms"]
    assert terms["preparation"]["code"] == "h24" and terms["preparation"]["hours"] == 24
    assert terms["free_delivery"] is False and terms["exchange"] is False
    assert terms["own_delivery"] is True and terms["shop_pickup"] is True  # as the store

    # a card carries the same terms (the list, and "other products" under a product)
    page = (await api.get(f"{API}/market/products")).json()["items"]
    by_name = {c["name"]: c for c in page}
    assert by_name["Robe sur mesure"]["terms"]["preparation"]["code"] == "made_to_order"
    assert by_name["Robe simple"]["terms"]["own_delivery"] is True
    others = (await api.get(f"{API}/market/products/{plain.id}")).json()["others"]
    assert others[0]["terms"]["free_delivery"] is True


async def test_a_mode_the_store_turned_off_is_false_even_if_the_product_said_yes(
    api, session, chic
):
    await set_modes(session, chic, ["carrier", "own"])
    product = await make_product(
        session, chic.profile.id, chic.user_id, own_delivery=True, shop_pickup=True
    )
    terms = (await api.get(f"{API}/market/products/{product.id}")).json()["terms"]
    assert terms["own_delivery"] is True and terms["shop_pickup"] is False  # no pickup mode
    await set_modes(session, chic, ["carrier"])
    terms = (await api.get(f"{API}/market/products/{product.id}")).json()["terms"]
    assert terms["own_delivery"] is False and terms["shop_pickup"] is False


async def test_the_exchange_days_come_from_the_setting(api, session, chic):
    session.add(Setting(key="product_exchange_days", value=14))
    await session.commit()
    product = await make_product(session, chic.profile.id, chic.user_id, exchange=True)
    terms = (await api.get(f"{API}/market/products/{product.id}")).json()["terms"]
    assert terms["exchange_days"] == 14


# ---------- the card's excerpt ----------


def test_the_excerpt_is_cut_at_a_word():
    text = "Robe droite en lin lavé, légère et opaque. Fermeture invisible au dos."
    assert excerpt_of(text, 120) == text
    assert excerpt_of(text, 20) == "Robe droite en lin"  # "lavé," would be cut in two
    assert excerpt_of("  ", 120) == "" and excerpt_of(None, 120) == ""
    assert excerpt_of("Robe  droite\n en   lin", 120) == "Robe droite en lin"  # one line
    assert excerpt_of("abcdefghijkl", 5) == "abcde"  # no space to cut at: cut in the word
    assert excerpt_of("Robe droite", 5) == "Robe"  # the cut falls just after a word
    assert excerpt_of("Robe droite", 0) == ""


async def test_a_card_has_an_excerpt_of_the_description(api, session, chic):
    long = "Robe droite en lin lavé, légère et opaque. " * 6
    await make_product(session, chic.profile.id, chic.user_id, name="Longue", description=long)
    await make_product(session, chic.profile.id, chic.user_id, name="Vide", description="")
    cards = {c["name"]: c for c in (await api.get(f"{API}/market/products")).json()["items"]}
    assert cards["Vide"]["excerpt"] == ""
    excerpt = cards["Longue"]["excerpt"]
    assert 100 <= len(excerpt) <= 120 and long.startswith(excerpt)
    assert not excerpt.endswith(" ") and excerpt.split()[-1] in long.split()  # a whole word


# ---------- the checkout follows them ----------


async def test_free_delivery_for_every_line_means_no_fee(api, session, signup, chic):
    free = await make_product(
        session, chic.profile.id, chic.user_id, name="Robe offerte", free_delivery=True
    )
    paid = await make_product(session, chic.profile.id, chic.user_id, name="Robe payante")
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, chic)

    # a card to the buyer's governorate: the fee is 0, the total is the price
    card = next(
        c
        for c in (await api.get(f"{API}/market/products", params={"governorate": "tunis"})).json()[
            "items"
        ]
        if c["name"] == "Robe offerte"
    )
    assert card["delivery"]["fee"] == "0.000" and card["delivery"]["total"] == "89.000"

    out = await put_order(api, headers, order_body(chic, free))
    assert out["fee"] == "0.000" and out["total"] == "89.000" and out["subtotal"] == "89.000"

    # one line that is not free: the usual fee for the whole order
    body = order_body(chic, free)
    body["lines"].append(order_body(chic, paid)["lines"][0])
    out = await put_order(api, headers, body)
    assert out["fee"] == "7.000" and out["total"] == "185.000"


async def test_the_basket_shows_no_fee_when_every_line_is_free(api, session, signup, chic):
    free = await make_product(session, chic.profile.id, chic.user_id, free_delivery=True)
    headers, _ = await buyer(session, signup)
    r = await api.put(
        f"{API}/me/basket/lines",
        json={"product_id": str(free.id), "options": {"colour": "beige", "size_clothes": "m"}},
        params={"governorate": "tunis"},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    group = r.json()["groups"][0]
    assert group["delivery"]["fee"] == "0.000" and group["delivery"]["total"] == "89.000"
    assert group["modes"][0]["code"] == "carrier" and group["modes"][0]["fee"] == "0.000"


async def test_a_mode_a_line_says_no_to_is_not_offered(api, session, signup, chic):
    await set_modes(session, chic, ["carrier", "own", "pickup"])
    open_ = await make_product(session, chic.profile.id, chic.user_id, name="Ouverte")
    no_own = await make_product(
        session, chic.profile.id, chic.user_id, name="Pas en livraison propre", own_delivery=False
    )
    no_pickup = await make_product(
        session, chic.profile.id, chic.user_id, name="Pas au magasin", shop_pickup=False
    )
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, chic)

    async def refused(product, mode: str) -> tuple[str, str]:
        extra = {"governorate": None, "city": None, "address": None} if mode == "pickup" else {}
        r = await api.post(
            f"{API}/me/orders/market",
            json=order_body(chic, product, mode=mode, **extra),
            headers=headers,
        )
        assert r.status_code == 422, r.text
        return code(r), r.json()["error"]["field"]

    assert await refused(no_own, "own") == ("mode_not_offered", "mode")
    assert await refused(no_pickup, "pickup") == ("mode_not_offered", "mode")
    # the other modes of those products, and every mode of the open one, still work
    out = await put_order(api, headers, order_body(chic, no_own, mode="carrier"))
    assert out["delivery"]["mode"] == "carrier"
    out = await put_order(api, headers, order_body(chic, open_, mode="own"))
    assert out["delivery"]["mode"] == "own"

    # the basket lists the modes every line allows
    for product in (open_, no_own):
        r = await api.put(
            f"{API}/me/basket/lines",
            json={
                "product_id": str(product.id),
                "options": {"colour": "beige", "size_clothes": "l"},
            },
            headers=headers,
        )
        assert r.status_code == 200, r.text
    modes = [m["code"] for m in r.json()["groups"][0]["modes"]]
    assert modes == ["carrier", "pickup"]  # `own` is out: one line says no


async def test_delivery_terms_are_only_ever_read_from_the_columns(session, chic):
    # a product made without terms has the column defaults (the migration's)
    product = await make_product(session, chic.profile.id, chic.user_id)
    row = await session.scalar(
        select(Product)
        .where(Product.id == uuid.UUID(str(product.id)))
        .execution_options(populate_existing=True)
    )
    assert row.preparation_code == "h24" and row.free_delivery is False and row.exchange is False
