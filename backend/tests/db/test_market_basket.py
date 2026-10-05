"""The basket on the server (ORD-1): lines grouped by store, merging, the stock limit, the options
still to choose, delivery to the reader's governorate and the modes a store offers, and `blocked`
(first order, not delivered, options missing, out of stock). Hard rules: no exact stock in an error,
the account's phone only masked, a product the Marché does not show cannot be added."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product, ProductVariant
from app.models.commerce import BasketLine, Order
from app.models.stores import StoreDelivery, StoreDeliveryZone, StoreDetails
from app.models.system import Setting
from app.models.users import User
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, open_store, relax_limits
from tests.db.orders_world import unlock

pytestmark = pytest.mark.integration

BEIGE_M = {"colour": "beige", "size_clothes": "m"}


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def amira(session, signup):
    """A buyer with a finished order already (no limit), so the basket tests are not about it."""
    headers, user_id = await buyer(session, signup)
    return headers, user_id


async def free_buyer(session, signup, store):
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, store)
    return headers, user_id


async def basket(api, headers, **params):
    r = await api.get(f"{API}/me/basket", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def add(api, headers, product, options=None, quantity=1, **params):
    return await api.put(
        f"{API}/me/basket/lines",
        json={"product_id": str(product.id), "options": options or {}, "quantity": quantity},
        params=params,
        headers=headers,
    )


async def test_the_basket_is_grouped_by_store_with_delivery_and_modes(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Dar Jasmin", delivery=False)
    session.add(
        StoreDelivery(
            profile_id=other.profile.id,
            ships_from_code="sfax",
            mode_codes=["carrier", "pickup"],
            fee_plan_code="flat",
            flat_fee=Decimal("5.000"),
            default_delay_days=3,
        )
    )
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == other.profile.id)
        .values(has_shop=True, shop_address="8 rue Ibn Khaldoun, Sfax")
    )
    robe = await make_product(session, chic.profile.id, chic.user_id, price="89.000")
    bougie = await make_product(
        session,
        other.profile.id,
        other.user_id,
        name="Bougie jasmin",
        price="12.500",
        axes=(),
        stock={(): 4},
    )
    headers, _ = await free_buyer(session, signup, chic)

    assert (await add(api, headers, robe, BEIGE_M, 2)).status_code == 200
    r = await add(api, headers, bougie, None, 1, governorate="sfax")
    assert r.status_code == 200, r.text
    out = r.json()

    assert out["count"] == 2
    assert out["phone_masked"].startswith("+216 •• ••• ") and len(out["phone_masked"]) == 15
    first, second = out["groups"]  # the stores in the order they were first added
    assert (
        first["store"]["name"] == "Chic Store" and first["store"]["verification_kind"] == "social"
    )
    assert second["store"]["name"] == "Dar Jasmin"
    line = first["lines"][0]
    assert (
        line["quantity"] == 2 and line["unit_price"] == "89.000" and line["line_total"] == "178.000"
    )
    assert line["missing_options"] == [] and line["in_stock"] is True
    assert line["product"]["name"] == "Robe lin beige" and line["product"]["sold_out"] is False
    assert first["subtotal"] == "178.000"
    # Delivery to Sfax: the fee and the total given to the delivery person (no money here).
    assert first["delivery"] == {
        "governorate": "sfax",
        "delivered": True,
        "fee": "7.000",
        "total": "185.000",
        "delay_days": 2,
    }
    assert first["modes"] == [
        {"code": "carrier", "fee": "7.000", "delivered": True, "delay_days": 2}
    ]
    assert first["ships_from"] == {"code": "tunis"} and first["pickup_address"] is None
    assert second["delivery"]["total"] == "17.500" and second["delivery"]["fee"] == "5.000"
    assert second["modes"] == [
        {"code": "carrier", "fee": "5.000", "delivered": True, "delay_days": 3},
        {"code": "pickup", "fee": "0.000", "delivered": True, "delay_days": 3},
    ]
    assert second["ships_from"] == {"code": "sfax"}
    assert second["pickup_address"] == "8 rue Ibn Khaldoun, Sfax"
    assert first["can_order"] and second["can_order"]
    assert first["blocked"] is None and second["blocked"] is None
    # Nothing leaks: the exact stock, the owner.
    assert "stock" not in str(out).replace("in_stock", "").replace("sold_out", "")
    assert str(chic.user_id) not in str(out)

    # Without a governorate: no totals, the modes' fees are not known.
    no_gov = await basket(api, headers)
    assert no_gov["groups"][0]["delivery"] is None
    assert no_gov["groups"][0]["modes"] == [
        {"code": "carrier", "fee": None, "delivered": None, "delay_days": None}
    ]
    assert no_gov["groups"][1]["modes"][1]["fee"] == "0.000"  # pickup is known without one


async def test_the_governorate_kept_on_the_account_is_the_default(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    await add(api, headers, robe, BEIGE_M)
    saved = await api.put(f"{API}/me/market/governorate", json={"code": "sousse"}, headers=headers)
    assert saved.status_code == 200, saved.text
    assert (await basket(api, headers))["groups"][0]["delivery"]["governorate"] == "sousse"
    r = await api.get(f"{API}/me/basket", params={"governorate": "atlantis"}, headers=headers)
    assert r.status_code == 422 and code(r) == "unknown_governorate"


async def test_the_same_product_and_options_merge_others_stay_apart(api, session, signup, chic):
    robe = await make_product(
        session, chic.profile.id, chic.user_id, stock={("beige", "m"): 5, ("beige", "l"): 5}
    )
    headers, _ = await free_buyer(session, signup, chic)
    await add(api, headers, robe, BEIGE_M, 1)
    assert (
        await add(api, headers, robe, {"size_clothes": "m", "colour": "beige"}, 2)
    ).status_code == 200
    await add(api, headers, robe, {"colour": "beige", "size_clothes": "l"}, 1)
    lines = (await basket(api, headers))["groups"][0]["lines"]
    assert [(ln["options"]["size_clothes"], ln["quantity"]) for ln in lines] == [("m", 3), ("l", 1)]
    rows = (await session.scalars(select(BasketLine))).all()
    assert len(rows) == 2


async def test_options_may_wait_and_are_flagged(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    await add(api, headers, robe, {"colour": "beige"})
    group = (await basket(api, headers))["groups"][0]
    assert group["lines"][0]["missing_options"] == ["size_clothes"]
    assert group["can_order"] is False and group["blocked"] == "options_missing"
    # choosing the size completes it
    line_id = group["lines"][0]["id"]
    r = await api.patch(
        f"{API}/me/basket/lines/{line_id}", json={"options": BEIGE_M}, headers=headers
    )
    assert r.status_code == 200, r.text
    group = r.json()["groups"][0]
    assert group["lines"][0]["missing_options"] == [] and group["blocked"] is None


async def test_what_cannot_be_added(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    # an option the product does not have, or a value no cell has
    r = await add(api, headers, robe, {"material": "lin"})
    assert r.status_code == 422 and code(r) == "invalid_options"
    r = await add(api, headers, robe, {"colour": "chartreuse"})
    assert r.status_code == 422 and code(r) == "invalid_options"
    # not on the Marché: a draft, a paused store
    draft = await make_product(session, chic.profile.id, chic.user_id, status="draft")
    r = await add(api, headers, draft)
    assert r.status_code == 404 and code(r) == "product_not_found"
    assert (await add(api, headers, SimpleNamespace(id=uuid.uuid4()))).status_code == 404
    # the store's owner does not buy from their own store
    r = await add(api, chic.headers, robe, BEIGE_M)
    assert r.status_code == 403 and code(r) == "own_store"
    # signed out
    assert (await api.get(f"{API}/me/basket")).status_code == 401
    assert (await basket(api, headers))["count"] == 0


async def test_the_quantity_stays_within_the_stock_and_the_stock_is_never_told(
    api, session, signup, chic
):
    robe = await make_product(session, chic.profile.id, chic.user_id)  # beige m: 3, beige l: 1
    headers, _ = await free_buyer(session, signup, chic)
    r = await add(api, headers, robe, BEIGE_M, 4)
    assert r.status_code == 409 and code(r) == "quantity_exceeds_stock"
    assert "3" not in r.text.replace(str(robe.id), "")  # not even the number left
    assert (await add(api, headers, robe, BEIGE_M, 3)).status_code == 200
    again = await add(api, headers, robe, BEIGE_M, 1)  # 3 + 1 > 3
    assert again.status_code == 409 and code(again) == "quantity_exceeds_stock"
    # a choice that is sold out
    await session.execute(
        update(ProductVariant)
        .where(
            ProductVariant.product_id == robe.id,
            ProductVariant.options["size_clothes"].astext == "l",
        )
        .values(stock=0)
    )
    await session.commit()
    r = await add(api, headers, robe, {"colour": "beige", "size_clothes": "l"})
    assert r.status_code == 409 and code(r) == "out_of_stock"


async def test_a_line_whose_stock_fell_blocks_its_group(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    await add(api, headers, robe, BEIGE_M, 2)
    await session.execute(
        update(ProductVariant)
        .where(
            ProductVariant.product_id == robe.id,
            ProductVariant.options["size_clothes"].astext == "m",
        )
        .values(stock=1)
    )
    await session.commit()
    group = (await basket(api, headers))["groups"][0]
    assert group["lines"][0]["in_stock"] is False and group["blocked"] == "out_of_stock"
    assert group["lines"][0]["product"]["sold_out"] is False  # one cell still holds one


async def test_a_product_taken_off_the_marche_stays_in_the_basket_unavailable(
    api, session, signup, chic
):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    await add(api, headers, robe, BEIGE_M)
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    line = (await basket(api, headers))["groups"][0]["lines"][0]
    assert line["product"]["available"] is False and line["in_stock"] is False


async def test_a_store_that_does_not_deliver_there_blocks_its_group_unless_pickup_only(
    api, session, signup, verified_stores, chic
):
    # chic: per-governorate plan that serves Tunis only
    await session.execute(
        update(StoreDelivery)
        .where(StoreDelivery.profile_id == chic.profile.id)
        .values(fee_plan_code="per_governorate", flat_fee=None)
    )
    session.add(
        StoreDeliveryZone(
            profile_id=chic.profile.id,
            governorate_code="tunis",
            served=True,
            fee=Decimal("6.000"),
            delay_days=1,
        )
    )
    shop = await open_store(
        session, signup, verified_stores, name="Atelier Retrait", delivery=False
    )
    session.add(
        StoreDelivery(
            profile_id=shop.profile.id,
            ships_from_code="tunis",
            mode_codes=["pickup"],
            fee_plan_code="per_governorate",
            default_delay_days=1,
        )
    )
    await session.commit()
    robe = await make_product(session, chic.profile.id, chic.user_id)
    pot = await make_product(
        session, shop.profile.id, shop.user_id, name="Pot", axes=(), stock={(): 2}
    )
    headers, _ = await free_buyer(session, signup, chic)
    await add(api, headers, robe, BEIGE_M)
    await add(api, headers, pot)

    south = await basket(api, headers, governorate="gabes")
    chic_group, pickup_group = south["groups"]
    assert chic_group["delivery"] == {
        "governorate": "gabes",
        "delivered": False,
        "fee": None,
        "total": None,
        "delay_days": None,
    }
    assert chic_group["can_order"] is False and chic_group["blocked"] == "not_delivered"
    # a store that offers pickup only is not blocked by the governorate; pickup is free
    assert pickup_group["blocked"] is None
    assert pickup_group["modes"] == [
        {"code": "pickup", "fee": "0.000", "delivered": True, "delay_days": 1}
    ]
    north = await basket(api, headers, governorate="tunis")
    assert (
        north["groups"][0]["blocked"] is None and north["groups"][0]["delivery"]["fee"] == "6.000"
    )
    # a product the store does not deliver to that governorate is not delivered there either
    await session.execute(
        update(Product).where(Product.id == robe.id).values(excluded_governorates=["tunis"])
    )
    await session.commit()
    assert (await basket(api, headers, governorate="tunis"))["groups"][0][
        "blocked"
    ] == "not_delivered"


async def test_a_new_account_can_order_from_one_store_at_a_time(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Dar Jasmin")
    robe = await make_product(session, chic.profile.id, chic.user_id)
    bougie = await make_product(
        session, other.profile.id, other.user_id, name="Bougie", axes=(), stock={(): 4}
    )
    headers, user_id = await buyer(session, signup)  # no finished order
    await add(api, headers, robe, BEIGE_M)
    await add(api, headers, bougie)
    first, second = (await basket(api, headers))["groups"]
    # only the first group that could be ordered is open; the other waits in the basket
    assert first["blocked"] is None and first["can_order"] is True
    assert second["blocked"] == "first_order_pending" and second["can_order"] is False

    # with an open order, every group waits
    open_order = Order(
        reference="ORD-OPEN01",
        store_profile_id=chic.profile.id,
        seller_user_id=chic.user_id,
        buyer_identifier_id=await session.scalar(
            select(User.phone_identifier_id).where(User.id == user_id)
        ),
        buyer_user_id=user_id,
        items=[],
        total=Decimal("10.000"),
        confirm_token="tok-open-1",
        source="market",
    )
    session.add(open_order)
    await session.commit()
    groups = (await basket(api, headers))["groups"]
    assert [g["blocked"] for g in groups] == ["first_order_pending", "first_order_pending"]

    # a finished order frees the account
    open_order.status, open_order.buyer_received_at = "delivered", datetime.now(UTC)
    await session.commit()
    assert [g["blocked"] for g in (await basket(api, headers))["groups"]] == [None, None]


async def test_change_and_remove_a_line_only_your_own(api, session, signup, chic):
    robe = await make_product(
        session, chic.profile.id, chic.user_id, stock={("beige", "m"): 5, ("beige", "l"): 5}
    )
    headers, _ = await free_buyer(session, signup, chic)
    other_headers, _ = await free_buyer(session, signup, chic)
    await add(api, headers, robe, BEIGE_M, 1)
    await add(api, headers, robe, {"colour": "beige", "size_clothes": "l"}, 2)
    lines = (await basket(api, headers))["groups"][0]["lines"]
    m_id, l_id = lines[0]["id"], lines[1]["id"]

    r = await api.patch(f"{API}/me/basket/lines/{m_id}", json={"quantity": 3}, headers=headers)
    assert r.json()["groups"][0]["lines"][0]["quantity"] == 3
    # the size changes into the other line's: the two merge, quantities add up
    r = await api.patch(
        f"{API}/me/basket/lines/{m_id}",
        json={"options": {"colour": "beige", "size_clothes": "l"}},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    merged = r.json()["groups"][0]["lines"]
    assert len(merged) == 1 and merged[0]["quantity"] == 5 and merged[0]["id"] == l_id
    # too many is refused, nothing changes
    r = await api.patch(f"{API}/me/basket/lines/{l_id}", json={"quantity": 6}, headers=headers)
    assert r.status_code == 409 and code(r) == "quantity_exceeds_stock"
    # someone else's line does not exist for you
    r = await api.patch(
        f"{API}/me/basket/lines/{l_id}", json={"quantity": 1}, headers=other_headers
    )
    assert r.status_code == 404, r.text
    r = await api.delete(f"{API}/me/basket/lines/{l_id}", headers=other_headers)
    assert r.status_code == 404, r.text
    r = await api.delete(f"{API}/me/basket/lines/{l_id}", headers=headers)
    assert r.status_code == 200 and r.json() == {
        "count": 0,
        "phone_masked": r.json()["phone_masked"],
        "groups": [],
    }
    # a removed line stays in the history, and the same choice can be added again
    row = await session.scalar(select(BasketLine).where(BasketLine.id == uuid.UUID(l_id)))
    assert row.removed_at is not None
    assert (
        await add(api, headers, robe, {"colour": "beige", "size_clothes": "l"})
    ).status_code == 200


async def test_the_basket_is_limited_in_lines(api, session, signup, chic):
    session.add(Setting(key="basket_max_lines", value=2))
    await session.commit()
    robe = await make_product(
        session, chic.profile.id, chic.user_id, stock={("beige", "m"): 5, ("beige", "l"): 5}
    )
    headers, _ = await free_buyer(session, signup, chic)
    assert (await add(api, headers, robe, BEIGE_M)).status_code == 200
    assert (
        await add(api, headers, robe, {"colour": "beige", "size_clothes": "l"})
    ).status_code == 200
    r = await add(api, headers, robe, {"colour": "beige"})
    assert r.status_code == 409 and code(r) == "basket_full"
    # adding to a line that is already there is not a new line
    assert (await add(api, headers, robe, BEIGE_M)).status_code == 200
