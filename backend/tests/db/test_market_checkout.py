"""Placing an order on the Marché (ORD-2): one store, complete options, stock taken, the price as
shown now, the fee from the store's delivery, a mode the store offers, the two boxes, the
first-order and missed-delivery limits, the basket lines used leaving the basket, the store told.
Hard rules: no money here (a total is given to the courier), the address and the name encrypted,
the buyer's phone never in an answer, one order = one store."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.core.tz import tunis_today
from app.models.catalogue import Product, ProductEvent, ProductVariant
from app.models.commerce import BasketLine, Order, OrderEvent, OrderLine
from app.models.images import Notification
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDelivery
from app.models.system import Setting
from app.services.market_orders.contact import decrypt_contact
from app.services.order_flow import move
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store, relax_limits
from tests.db.orders_world import API, missed_order, order_body, put_order, unlock

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def free_buyer(session, signup, store):
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, store)
    return headers, user_id


async def place(api, headers, body):
    return await api.post(f"{API}/me/orders/market", json=body, headers=headers)


async def stock(session, product, **options) -> int:
    rows = await session.scalars(
        select(ProductVariant)
        .where(ProductVariant.product_id == product.id)
        .execution_options(populate_existing=True)
    )
    return {tuple(v.options.values()): v.stock for v in rows}[tuple(options.values())]


async def test_an_order_is_placed_with_its_lines_totals_and_first_event(api, session, signup, chic):
    robe = await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        price="89.000",
        promo_price="79.000",
        promo_ends_at=datetime.now(UTC) + timedelta(days=2),
    )
    headers, user_id = await free_buyer(session, signup, chic)
    body = order_body(chic, robe, quantity=2, phone2="+216 98 111 222", note="Appelez avant")

    out = await put_order(api, headers, body)

    # the promotion running now is the price; the fee is the store's; the total goes to the courier
    assert out["source"] == "market" and out["status"] == "pending_confirmation"
    assert out["reference"].startswith("ORD-")
    assert out["lines"][0]["unit_price"] == "79.000" and out["lines"][0]["quantity"] == 2
    assert out["lines"][0]["options"] == {"colour": "beige", "size_clothes": "m"}
    assert out["subtotal"] == "158.000" and out["fee"] == "7.000" and out["total"] == "165.000"
    assert out["payment_method"] == "cod" and out["currency"] == "TND"
    assert out["expected_on"] == (tunis_today() + timedelta(days=2)).isoformat()
    assert out["status_name"]["fr"] == "Passée"
    assert out["next_action"] == "cancel_possible" and out["can_cancel"] is True
    assert out["can_contest"] is False and out["contact_views"] == []
    assert out["how_it_went"] == {"mine": None, "theirs": None, "shown": False}
    assert [s["status"] for s in out["steps"]] == ["pending_confirmation"]
    assert out["store"]["name"] == "Chic Store" and out["lines_summary"]["count"] == 1
    # what the buyer gave comes back to the buyer, in clear
    assert out["delivery"] == {
        "mode": "carrier",
        "governorate": "tunis",
        "city": "La Marsa",
        "address": "12 rue des Jasmins, résidence Les Pins",
        "recipient": "Amira Test",
        "phone2": "+21698111222",
        "note": "Appelez avant",
    }
    assert str(chic.user_id) not in str(out)  # the seller's account is never named

    order = await session.get(Order, uuid.UUID(out["id"]))
    assert order.buyer_user_id == user_id and order.seller_user_id == chic.user_id
    assert order.consent_at and order.commitment_at and order.buyer_confirmed_at
    assert order.confirm_token and order.access_until is None
    assert order.items[0]["name"] == "Robe lin beige" and order.items[0]["qty"] == 2
    assert order.items[0]["color"] == "beige" and order.items[0]["size"] == "m"
    # the address, the name and the second number are encrypted, never in the clear in the row
    assert order.delivery_encrypted and b"Jasmins" not in order.delivery_encrypted
    assert decrypt_contact(get_crypto(), order.delivery_encrypted)["recipient"] == "Amira Test"
    # the stock of the cell was taken; the line keeps the variant
    assert await stock(session, robe, colour="beige", size_clothes="m") == 1
    line = await session.scalar(select(OrderLine).where(OrderLine.order_id == order.id))
    assert line.variant_id is not None and line.stock_returned_at is None
    events = (
        await session.scalars(select(OrderEvent).where(OrderEvent.order_id == order.id))
    ).all()
    assert [e.status for e in events] == ["pending_confirmation"]
    # the store is told, with ids only
    told = await session.scalars(select(Notification).where(Notification.kind == "order.placed"))
    told = list(told)
    assert len(told) == 1 and told[0].user_id == chic.user_id
    assert told[0].payload == {"order_id": out["id"]}


async def test_the_basket_lines_used_leave_the_basket(api, session, signup, chic):
    robe = await make_product(
        session, chic.profile.id, chic.user_id, stock={("beige", "m"): 5, ("beige", "l"): 5}
    )
    headers, _ = await free_buyer(session, signup, chic)
    for size in ("m", "l"):
        r = await api.put(
            f"{API}/me/basket/lines",
            json={
                "product_id": str(robe.id),
                "options": {"colour": "beige", "size_clothes": size},
                "quantity": 1,
            },
            headers=headers,
        )
        assert r.status_code == 200
    lines = (await api.get(f"{API}/me/basket", headers=headers)).json()["groups"][0]["lines"]
    body = order_body(chic, robe)
    body["basket_line_ids"] = [lines[0]["id"], str(uuid.uuid4())]  # an unknown id changes nothing
    await put_order(api, headers, body)
    left = (await api.get(f"{API}/me/basket", headers=headers)).json()["groups"][0]["lines"]
    assert [ln["id"] for ln in left] == [lines[1]["id"]]
    row = await session.scalar(select(BasketLine).where(BasketLine.id == uuid.UUID(lines[0]["id"])))
    assert row.removed_at is not None


async def test_the_last_unit_logs_sold_out_and_a_cancel_gives_it_back(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, stock={("beige", "l"): 1})
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(
        api, headers, order_body(chic, robe, {"colour": "beige", "size_clothes": "l"})
    )
    kinds = list(
        await session.scalars(select(ProductEvent.kind).where(ProductEvent.product_id == robe.id))
    )
    assert "sold_out" in kinds
    # sold out now: nobody else gets it
    other, _ = await free_buyer(session, signup, chic)
    r = await place(api, other, order_body(chic, robe, {"colour": "beige", "size_clothes": "l"}))
    assert r.status_code == 409 and code(r) == "out_of_stock"
    # the buyer cancels: it is back on sale
    r = await api.post(f"{API}/me/orders/{out['id']}/cancel", headers=headers)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert await stock(session, robe, colour="beige", size_clothes="l") == 1


async def test_a_product_without_options_and_a_pickup_order(api, session, signup, verified_stores):
    shop = await open_store(session, signup, verified_stores, name="Dar Jasmin", delivery=False)
    session.add(
        StoreDelivery(
            profile_id=shop.profile.id,
            ships_from_code="sfax",
            mode_codes=["carrier", "pickup"],
            fee_plan_code="flat",
            flat_fee=Decimal("5.000"),
            default_delay_days=3,
        )
    )
    await session.commit()
    bougie = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Bougie jasmin",
        price="12.500",
        axes=(),
        stock={(): 4},
    )
    headers, _ = await free_buyer(session, signup, shop)
    body = order_body(shop, bougie, {}, 2, mode="pickup", governorate=None, city=None, address=None)
    out = await put_order(api, headers, body)
    # pickup: no fee, no address (even when one is sent), paid at pickup
    assert out["fee"] == "0.000" and out["total"] == "25.000" and out["subtotal"] == "25.000"
    assert out["delivery"]["mode"] == "pickup" and out["delivery"]["address"] is None
    assert out["expected_on"] == (tunis_today() + timedelta(days=3)).isoformat()
    sent = order_body(
        shop, bougie, {}, 1, mode="pickup"
    )  # an address sent with a pickup is dropped
    other, _ = await free_buyer(session, signup, shop)
    kept = await put_order(api, other, sent)
    assert kept["delivery"]["address"] is None and kept["fee"] == "0.000"


async def test_the_two_boxes_are_needed(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    for box in ("consent", "commitment"):
        body = order_body(chic, robe)
        body[box] = False
        r = await place(api, headers, body)
        assert r.status_code == 422 and code(r) == "consent_required"
        assert r.json()["error"]["field"] == box
    assert await stock(session, robe, colour="beige", size_clothes="m") == 3  # nothing was taken


async def test_options_must_be_complete_and_real(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    r = await place(api, headers, order_body(chic, robe, {"colour": "beige"}))
    assert r.status_code == 422 and code(r) == "options_missing"
    assert r.json()["error"]["missing"] == ["size_clothes"]
    r = await place(api, headers, order_body(chic, robe, {}))
    assert code(r) == "options_missing"
    r = await place(api, headers, order_body(chic, robe, {"colour": "beige", "size_clothes": "xs"}))
    assert r.status_code == 422 and code(r) == "invalid_options"
    r = await place(
        api, headers, order_body(chic, robe, {"colour": "beige", "size_clothes": "m", "x": "y"})
    )
    assert code(r) == "invalid_options"
    assert await stock(session, robe, colour="beige", size_clothes="m") == 3


async def test_the_stock_is_checked_on_the_sum_of_the_lines_and_never_told(
    api, session, signup, chic
):
    robe = await make_product(session, chic.profile.id, chic.user_id)  # beige m: 3
    headers, _ = await free_buyer(session, signup, chic)
    body = order_body(chic, robe, quantity=2)
    body["lines"].append(dict(body["lines"][0]))  # the same cell asked twice: 2 + 2 > 3
    r = await place(api, headers, body)
    assert r.status_code == 409 and code(r) == "quantity_exceeds_stock"
    assert "stock" not in r.json()["error"] and " 3" not in r.text
    assert await stock(session, robe, colour="beige", size_clothes="m") == 3
    # two lines of the same product with different cells are one order, one fee
    body = order_body(chic, robe, quantity=2)
    body["lines"].append(
        {
            "product_id": str(robe.id),
            "options": {"colour": "beige", "size_clothes": "l"},
            "quantity": 1,
        }
    )
    out = await put_order(api, headers, body)
    assert len(out["lines"]) == 2 and out["subtotal"] == "267.000" and out["total"] == "274.000"


async def test_one_order_is_one_store_and_only_what_the_marche_shows(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Dar Jasmin")
    robe = await make_product(session, chic.profile.id, chic.user_id)
    bougie = await make_product(
        session, other.profile.id, other.user_id, name="Bougie", axes=(), stock={(): 4}
    )
    headers, _ = await free_buyer(session, signup, chic)
    body = order_body(chic, robe)
    body["lines"].append({"product_id": str(bougie.id), "options": {}, "quantity": 1})
    r = await place(api, headers, body)
    assert r.status_code == 422 and code(r) == "one_store_per_order"
    # a paused product, an unknown store, the store's own account
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    r = await place(api, headers, order_body(chic, robe))
    assert r.status_code == 404 and code(r) == "product_not_found"
    body = order_body(chic, bougie)
    body["store_profile_id"] = str(uuid.uuid4())
    assert code(await place(api, headers, body)) == "store_not_found"
    own = await place(api, other.headers, order_body(other, bougie, {}))
    assert own.status_code == 403 and code(own) == "own_store"


async def test_the_delivery_choice_is_checked(api, session, signup, verified_stores, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, stock={("beige", "m"): 20})
    headers, _ = await free_buyer(session, signup, chic)

    async def refused(**delivery):
        r = await place(api, headers, order_body(chic, robe, **delivery))
        assert r.status_code == 422, r.text
        return code(r), r.json()["error"].get("field")

    assert await refused(mode="drone") == ("unknown_mode", "mode")
    assert await refused(mode="pickup") == ("mode_not_offered", "mode")  # chic only has a carrier
    assert await refused(mode="own") == ("mode_not_offered", "mode")
    assert await refused(governorate="atlantis") == ("unknown_governorate", "governorate")
    assert await refused(governorate=None) == ("governorate_required", "governorate")
    assert await refused(city=None) == ("city_required", "city")
    assert await refused(address="rue") == ("address_required", "address")
    assert await refused(recipient=" ") == ("recipient_required", "recipient")
    assert await refused(phone2="12345") == ("phone2_invalid", "phone2")
    # the usual guard on the note: no phone number in it
    r = await place(api, headers, order_body(chic, robe, note="appelez le 98 765 432"))
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"
    assert await stock(session, robe, colour="beige", size_clothes="m") == 20
    # a governorate the store does not serve
    await session.execute(
        update(StoreDelivery)
        .where(StoreDelivery.profile_id == chic.profile.id)
        .values(fee_plan_code="per_governorate", flat_fee=None)
    )
    await session.commit()
    assert await refused(governorate="gabes") == ("not_delivered", "governorate")
    # a product the store does not deliver to that governorate
    await session.execute(
        update(StoreDelivery).where(StoreDelivery.profile_id == chic.profile.id).values(flat_fee=7)
    )
    await session.execute(
        update(StoreDelivery)
        .where(StoreDelivery.profile_id == chic.profile.id)
        .values(fee_plan_code="flat")
    )
    await session.execute(
        update(Product).where(Product.id == robe.id).values(excluded_governorates=["sfax"])
    )
    await session.commit()
    assert await refused(governorate="sfax") == ("not_delivered", "governorate")
    ok = await place(api, headers, order_body(chic, robe, governorate="tunis"))
    assert ok.status_code == 201, ok.text


async def test_a_new_account_has_one_open_order_until_one_is_finished(
    api, session, signup, verified_stores, chic
):
    robe = await make_product(session, chic.profile.id, chic.user_id, stock={("beige", "m"): 20})
    headers, _ = await buyer(session, signup)  # no finished order
    first = await put_order(api, headers, order_body(chic, robe))
    r = await place(api, headers, order_body(chic, robe))
    assert r.status_code == 409 and code(r) == "first_order_pending"
    error = r.json()["error"]
    assert error["reason"] == "first_order"
    assert error["order"] == {"id": first["id"], "reference": first["reference"]}
    assert await stock(session, robe, colour="beige", size_clothes="m") == 19  # only the first
    # a cancelled order frees the buyer
    r = await api.post(f"{API}/me/orders/{first['id']}/cancel", headers=headers)
    assert r.status_code == 200
    second = await put_order(api, headers, order_body(chic, robe))
    # the buyer says it arrived (the store has to confirm, ship... in between)
    order = await session.get(Order, uuid.UUID(second["id"]))
    for step in ("confirmed", "shipped"):
        await move(session, order, step, actor_user_id=chic.user_id)
    await session.commit()
    r = await api.post(f"{API}/me/orders/{second['id']}/received", headers=headers)
    assert r.status_code == 200, r.text
    third = await place(api, headers, order_body(chic, robe))
    assert third.status_code == 201, third.text
    fourth = await place(api, headers, order_body(chic, robe))  # no limit now: several open
    assert fourth.status_code == 201, fourth.text


async def test_two_missed_deliveries_put_the_account_back_to_one_open_order(
    api, session, signup, chic
):
    robe = await make_product(session, chic.profile.id, chic.user_id, stock={("beige", "m"): 20})
    headers, user_id = await free_buyer(session, signup, chic)
    await missed_order(session, user_id, chic, "returned")
    await put_order(api, headers, order_body(chic, robe))
    await put_order(api, headers, order_body(chic, robe))  # one miss: still free
    await missed_order(session, user_id, chic, "not_picked_up")
    r = await place(api, headers, order_body(chic, robe))
    assert r.status_code == 409 and code(r) == "first_order_pending"
    assert r.json()["error"]["reason"] == "missed_deliveries"


async def test_a_contested_miss_does_not_count(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, stock={("beige", "m"): 20})
    headers, user_id = await free_buyer(session, signup, chic)
    await missed_order(session, user_id, chic, "returned", contested=True)
    await missed_order(session, user_id, chic, "refused")
    await put_order(api, headers, order_body(chic, robe))
    await put_order(api, headers, order_body(chic, robe))  # one counted miss only


async def test_a_received_order_after_the_misses_starts_the_count_again(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, stock={("beige", "m"): 20})
    headers, user_id = await buyer(session, signup)
    await missed_order(session, user_id, chic, "returned")
    await missed_order(session, user_id, chic, "returned")
    r = await place(api, headers, order_body(chic, robe))
    assert r.status_code == 201  # never received anything: the first-order limit (no open order)
    await unlock(session, user_id, chic)  # a received order, later than both misses
    assert (await place(api, headers, order_body(chic, robe))).status_code == 201


async def test_the_limit_of_a_store_born_here_applies(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, stock={("beige", "m"): 20})
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == chic.profile.id)
        .values(verification_kind="native")
    )
    session.add(Setting(key="native_store_open_orders_max", value=1))
    await session.commit()
    headers, _ = await free_buyer(session, signup, chic)
    other, _ = await free_buyer(session, signup, chic)
    await put_order(api, headers, order_body(chic, robe))
    r = await place(api, other, order_body(chic, robe))
    assert r.status_code == 409 and code(r) == "new_store_order_limit"
    assert await stock(session, robe, colour="beige", size_clothes="m") == 19


async def test_signed_out_and_unknown_body_fields(api, session, chic):
    r = await api.post(f"{API}/me/orders/market", json={})
    assert r.status_code == 401
