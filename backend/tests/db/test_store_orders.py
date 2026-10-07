"""The store's side of its orders (ORD-5, ORD-7): one list for the order book and the Marché orders,
the tabs and counts, the moves of a store (confirm, decline, ship with a typed tracking, delivered,
returned, not picked up), the private note, the bulk confirm and the packing list."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.models.commerce import Order, OrderEvent
from app.models.system import Setting
from app.models.users import User
from app.services.market_orders import store_rules
from tests.db.catalogue_factory import make_product
from tests.db.market_world import add_photo, code, open_store
from tests.db.store_order_factory import make_market_order
from tests.db.store_order_world import (
    STORE,
    L,
    M,
    World,
    act,
    fresh,
    ids,
    listing,
    make_world,
    place,
    stock,
    told,
)


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores)


# ---------- the gate ----------


async def test_a_buyer_account_has_no_store_orders(api, signup):
    headers, _ = await signup("22900001")
    assert (await api.get(STORE, headers=headers)).status_code == 404
    r = await api.get(STORE, headers=headers)
    assert code(r) == "no_store"


async def test_an_order_of_another_store_is_not_found(api, session, signup, verified_stores, world):
    order = await place(session, world)
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    for method, path, body in (
        ("get", f"{STORE}/{order.id}", None),
        ("post", f"{STORE}/{order.id}/confirm", {}),
        ("post", f"{STORE}/{order.id}/contact", {"field": "phone"}),
        ("put", f"{STORE}/{order.id}/note", {"text": "x"}),
    ):
        r = await getattr(api, method)(
            path, headers=other.headers, **({"json": body} if body else {})
        )
        assert r.status_code == 404 and code(r) == "not_found", path


# ---------- the list ----------


async def test_the_list_sorts_orders_in_tabs_and_counts_them(api, session, world):
    w = world
    pending = await place(session, w)
    confirmed = await place(session, w, steps=("confirmed",))
    pickup = await place(session, w, mode="pickup", steps=("confirmed",))
    shipped = await place(session, w, steps=("confirmed", "shipped"))
    waiting_buyer = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    to_answer = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    cancelled = await place(session, w, steps=("cancelled",))
    finished = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    now = datetime.now(UTC)
    await session.execute(
        update(Order).where(Order.id == to_answer.id).values(buyer_received_at=now)
    )
    await session.execute(
        update(Order)
        .where(Order.id == finished.id)
        .values(
            buyer_received_at=now,
            store_went_well=True,
            as_pictured=True,
            outcome_shown_at=now,
        )
    )
    await session.commit()

    page = await listing(api, w)
    assert page["counts"] == {"all": 8, "to_do": 4, "on_the_way": 2, "done": 2}
    assert Decimal(page["to_collect"]) == Decimal("192.000")  # two parcels at 96.000
    to_do = ids(await listing(api, w, tab="to_do"))
    way = ids(await listing(api, w, tab="on_the_way"))
    done = ids(await listing(api, w, tab="done"))
    assert to_do == {str(o.id) for o in (pending, confirmed, pickup, to_answer)}
    assert way == {str(o.id) for o in (shipped, waiting_buyer)}
    assert done == {str(o.id) for o in (cancelled, finished)}
    # the tabs are exact: one tab per order, and the next action says why an order is "to do"
    by_id = {i["id"]: i for i in page["items"]}
    assert {i: by_id[i]["next_action"] for i in to_do} == {
        str(pending.id): "confirm",
        str(confirmed.id): "ship",
        str(pickup.id): "hand_over",
        str(to_answer.id): "answer_how_it_went",
    }
    assert all(by_id[i]["next_action"] is None for i in way | done)
    # the Python rules and the SQL tabs are the same rules
    for order in (
        await session.scalars(select(Order).execution_options(populate_existing=True))
    ).all():
        assert (store_rules.next_action(order) is not None) == (str(order.id) in to_do)


async def test_a_list_item_says_what_the_store_needs(api, session, world):
    w = world
    await add_photo(session, w.product, w.shop.user_id)
    order = await place(session, w, (w.product, M, 2), (w.product, L, 1), reference="ORD-AAAAAA")
    item = (await listing(api, w))["items"][0]
    assert item["id"] == str(order.id) and item["reference"] == "ORD-AAAAAA"
    assert item["source"] == "market" and item["status"] == "pending_confirmation"
    assert item["status_name"]["fr"] == "Passée" and item["status_name"]["en"] == "Placed"
    nick = (await session.get_one(User, w.buyer_id)).nickname
    assert item["buyer"] == {"nickname": nick}
    summary = item["lines_summary"]
    assert summary["first_name"] == "Robe lin beige" and summary["count"] == 2
    assert summary["photo"]["url"] and summary["photo"]["thumb_url"]
    assert Decimal(item["total"]) == Decimal("274.000")  # 3 x 89 + 7 (the courier's fee)
    assert Decimal(item["fee"]) == Decimal("7.000")
    assert item["expected_on"] == order.expected_on.isoformat()
    assert item["next_action"] == "confirm" and item["actions"] == ["confirm", "decline"]
    deadline = datetime.fromisoformat(item["confirm_by"])
    assert abs(deadline - (order.created_at + timedelta(hours=24))) < timedelta(seconds=2)
    assert item["tracking_number"] is None
    assert item["last_event"]["status"] == "pending_confirmation"


async def test_paging_and_search(api, session, world):
    w = world
    robe = await place(session, w, reference="ORD-ROBE11")
    other_product = await make_product(
        session, w.shop.profile.id, w.shop.user_id, name="Chemise en lin", stock={("beige", "m"): 9}
    )
    shirt = await place(session, w, (other_product, {"colour": "beige", "size_clothes": "m"}, 1))
    await place(session, w)
    first = await listing(api, w, limit=2)
    assert len(first["items"]) == 2 and first["next_cursor"]
    second = await listing(api, w, limit=2, cursor=first["next_cursor"])
    assert len(second["items"]) == 1 and second["next_cursor"] is None
    seen = [i["id"] for i in first["items"] + second["items"]]
    assert len(set(seen)) == 3
    assert first["counts"]["all"] == 3  # the counts do not depend on the page
    assert ids(await listing(api, w, q="chemise")) == {str(shirt.id)}
    assert ids(await listing(api, w, q="ORD-ROBE")) == {str(robe.id)}
    nick = (await session.get_one(User, w.buyer_id)).nickname
    assert len(ids(await listing(api, w, q=nick[:6]))) == 3
    assert ids(await listing(api, w, q="zzz")) == set()
    assert (await listing(api, w, q="chemise"))["counts"]["all"] == 3
    bad = await api.get(STORE, headers=w.shop.headers, params={"cursor": "oops"})
    assert code(bad) == "invalid_cursor"
    bad = await api.get(STORE, headers=w.shop.headers, params={"tab": "nope"})
    assert bad.status_code == 422


async def test_the_order_book_is_in_the_same_list(api, session, world):
    w = world
    r = await api.post(
        "/api/v1/orders",
        json={
            "buyer_phone": "22 111 111",
            "items": [
                {
                    "name": "Nike Air Max",
                    "size": "42",
                    "color": "noir",
                    "qty": 2,
                    "unit_price": "100",
                }
            ],
            "city": "Sfax",
        },
        headers=w.shop.headers,
    )
    assert r.status_code == 201, r.text
    await place(session, w)
    page = await listing(api, w)
    book = next(i for i in page["items"] if i["source"] == "book")
    assert book["buyer"] is None and book["fee"] is None
    assert book["lines_summary"] == {"first_name": "Nike Air Max", "count": 1, "photo": None}
    assert Decimal(book["total"]) == Decimal("200.000")
    assert book["next_action"] is None  # the buyer confirms it on WhatsApp
    found = await listing(api, w, q="air max")
    assert [i["source"] for i in found["items"]] == ["book"]
    detail = await api.get(f"{STORE}/{book['id']}", headers=w.shop.headers)
    assert detail.status_code == 200, detail.text
    line = detail.json()["lines"][0]
    assert line["name"] == "Nike Air Max" and line["options"] == {"size": "42", "color": "noir"}
    assert line["quantity"] == 2 and Decimal(line["line_total"]) == Decimal("200.000")
    # the same moves exist for it, but a Marché-only move answers clearly
    r = await api.post(f"{STORE}/{book['id']}/confirm", json={}, headers=w.shop.headers)
    assert r.status_code == 422 and code(r) == "not_a_market_order"
    r = await api.post(
        f"{STORE}/{book['id']}/ship", json={"tracking_number": "AR1"}, headers=w.shop.headers
    )
    assert r.status_code == 400 and code(r) == "invalid_transition"  # not confirmed yet


# ---------- the moves ----------


async def test_confirm_tells_the_buyer_once(api, session, world):
    w = world
    order = await place(session, w)
    item = (await act(api, w, order, "confirm")).json()
    assert item["status"] == "confirmed" and item["next_action"] == "ship"
    assert item["actions"] == ["ship", "cancel"] and item["confirm_by"] is None
    assert await told(session, w.buyer_id, "order.confirmed") == [{"order_id": str(order.id)}]
    order = await fresh(session, order)
    assert order.confirmed_at is not None
    again = await act(api, w, order, "confirm", ok=False)
    assert again.status_code == 400 and code(again) == "invalid_transition"


async def test_decline_gives_the_stock_back_with_a_reason_code(api, session, world):
    w = world
    order = await place(session, w, (w.product, M, 3))
    assert await stock(session, w.product, M) == 27
    bad = await act(api, w, order, "decline", {"reason": "because"}, ok=False)
    assert bad.status_code == 422 and code(bad) == "reason_invalid"
    item = (await act(api, w, order, "decline", {"reason": "out_of_stock"})).json()
    assert item["status"] == "declined" and item["next_action"] is None
    assert item["status_name"]["fr"] == "Refusée par la boutique"
    assert await stock(session, w.product, M) == 30
    assert await told(session, w.buyer_id, "order.declined") == [
        {"order_id": str(order.id), "reason": "out_of_stock"}
    ]
    assert (await listing(api, w, tab="done"))["counts"]["done"] == 1
    again = await act(api, w, order, "decline", {"reason": "out_of_stock"}, ok=False)
    assert code(again) == "invalid_transition"
    assert await stock(session, w.product, M) == 30  # given back once


async def test_ship_types_the_tracking(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    bad = await act(api, w, order, "ship", {"carrier_code": "nobody"}, ok=False)
    assert bad.status_code == 422 and code(bad) == "invalid_carrier"
    item = (
        await act(api, w, order, "ship", {"tracking_number": " AR12345 ", "carrier_code": "Intigo"})
    ).json()
    assert item["status"] == "shipped" and item["tracking_number"] == "AR12345"
    assert item["next_action"] is None
    assert item["actions"] == ["delivered", "returned", "refused"]
    row = await fresh(session, order)
    assert row.carrier_code == "intigo" and row.delivery_company == "Intigo"
    assert row.shipped_at is not None
    assert await told(session, w.buyer_id, "order.shipped") == [
        {"order_id": str(order.id), "carrier_code": "intigo"}
    ]
    detail = (await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)).json()
    assert detail["tracking"] == {
        "tracking_number": "AR12345",
        "carrier_code": "intigo",
        "carrier_name": "Intigo",
    }
    # without a number is allowed: the store hands it over and types the number later or never
    other = await place(session, w, steps=("confirmed",))
    item = (await act(api, w, other, "ship")).json()
    assert item["status"] == "shipped" and item["tracking_number"] is None


async def test_ship_is_for_confirmed_orders_that_are_not_pickups(api, session, world):
    w = world
    pending = await place(session, w)
    r = await act(api, w, pending, "ship", ok=False)
    assert r.status_code == 400 and code(r) == "invalid_transition"
    pickup = await place(session, w, mode="pickup", steps=("confirmed",))
    r = await act(api, w, pickup, "ship", ok=False)
    assert r.status_code == 409 and code(r) == "pickup_order"
    assert store_rules.actions(await session.get_one(Order, pickup.id), datetime.now(UTC), 3) == [
        "delivered",
        "cancel",
    ]


async def test_delivered_opens_the_contact_window_and_asks_the_buyer(api, session, world):
    w = world
    shipped = await place(session, w, steps=("confirmed", "shipped"))
    item = (await act(api, w, shipped, "delivered")).json()
    assert item["status"] == "delivered" and item["actions"] == ["returned"]
    row = await fresh(session, shipped)
    assert row.delivered_at is not None
    assert abs(row.access_until - (row.delivered_at + timedelta(days=14))) < timedelta(seconds=5)
    assert await told(session, w.buyer_id, "order.delivered") == [{"order_id": str(shipped.id)}]
    # a parcel not yet handed to the courier is not delivered; a pickup and an own delivery are
    carrier = await place(session, w, steps=("confirmed",))
    r = await act(api, w, carrier, "delivered", ok=False)
    assert r.status_code == 400 and code(r) == "invalid_transition"
    pickup = await place(session, w, mode="pickup", steps=("confirmed",))
    assert (await act(api, w, pickup, "delivered")).json()["status"] == "delivered"
    own = await place(session, w, mode="own", steps=("confirmed",))
    assert (await listing(api, w))["items"][0]["next_action"] == "hand_over"
    assert (await act(api, w, own, "delivered")).json()["status"] == "delivered"


async def test_returned_puts_the_stock_back_and_tells_the_buyer(api, session, world):
    w = world
    order = await place(session, w, (w.product, L, 2), steps=("confirmed", "shipped"))
    assert await stock(session, w.product, L) == 28
    item = (await act(api, w, order, "returned", {"note": "colis refusé, retour reçu"})).json()
    assert item["status"] == "returned"
    assert await stock(session, w.product, L) == 30
    assert await told(session, w.buyer_id, "order.returned") == [{"order_id": str(order.id)}]
    row = await fresh(session, order)
    assert row.closed_at is not None and row.access_until is not None
    last = await session.scalar(
        select(OrderEvent).where(OrderEvent.order_id == order.id).order_by(OrderEvent.id.desc())
    )
    assert last.status == "returned" and last.note == "colis refusé, retour reçu"
    # a delivered parcel can come back too
    delivered = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    assert (await act(api, w, delivered, "returned")).json()["status"] == "returned"
    pending = await place(session, w)
    r = await act(api, w, pending, "returned", ok=False)
    assert code(r) == "invalid_transition"


async def test_not_picked_up_waits_for_the_days_of_the_hold(api, session, world):
    w = world
    pickup = await place(session, w, (w.product, M, 2), mode="pickup", steps=("confirmed",))
    r = await act(api, w, pickup, "not-picked-up", ok=False)
    assert r.status_code == 409 and code(r) == "pickup_hold_not_over"
    assert "not_picked_up" not in (await listing(api, w))["items"][0]["actions"]
    await session.execute(
        update(Order)
        .where(Order.id == pickup.id)
        .values(confirmed_at=datetime.now(UTC) - timedelta(days=4))
    )
    await session.commit()
    assert "not_picked_up" in (await listing(api, w))["items"][0]["actions"]
    item = (await act(api, w, pickup, "not-picked-up")).json()
    assert item["status"] == "not_picked_up" and item["status_name"]["fr"] == "Non retirée"
    assert await stock(session, w.product, M) == 30
    assert await told(session, w.buyer_id, "order.not_picked_up") == [{"order_id": str(pickup.id)}]
    carrier = await place(session, w, steps=("confirmed",))
    r = await act(api, w, carrier, "not-picked-up", ok=False)
    assert r.status_code == 409 and code(r) == "not_a_pickup_order"


async def test_the_private_note(api, session, world):
    w = world
    order = await place(session, w)
    r = await api.put(
        f"{STORE}/{order.id}/note", json={"text": "  rappeler jeudi  "}, headers=w.shop.headers
    )
    assert r.status_code == 200, r.text
    detail = (await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)).json()
    assert detail["note"] == "rappeler jeudi"
    r = await api.put(f"{STORE}/{order.id}/note", json={"text": ""}, headers=w.shop.headers)
    assert (await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)).json()["note"] is None
    assert not await told(session, w.buyer_id, "order.confirmed")  # a note tells nobody


async def test_bulk_confirm_goes_through_and_names_the_skipped(
    api, session, signup, verified_stores, world
):
    w = world
    one, two = await place(session, w), await place(session, w)
    already = await place(session, w, steps=("confirmed",))
    other = await open_store(session, signup, verified_stores, name="Autre")
    foreign = await make_market_order(
        session,
        store_profile_id=other.profile.id,
        store_user_id=other.user_id,
        buyer_user_id=w.buyer_id,
        lines=[
            (
                await make_product(
                    session, other.profile.id, other.user_id, stock={("beige", "m"): 3}
                ),
                M,
                1,
            )
        ],
    )
    ghost = uuid.uuid4()
    ids = [str(i) for i in (one.id, already.id, foreign.id, ghost, two.id, one.id)]
    r = await api.post(f"{STORE}/confirm", json={"ids": ids}, headers=w.shop.headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["confirmed"] == [str(one.id), str(two.id)]
    assert {s["id"]: s["code"] for s in body["skipped"]} == {
        str(already.id): "invalid_transition",
        str(foreign.id): "not_found",
        str(ghost): "not_found",
    }
    assert len(await told(session, w.buyer_id, "order.confirmed")) == 2
    assert (await fresh(session, foreign)).status == "pending_confirmation"
    session.add(Setting(key="store_orders_bulk_max", value=1))
    await session.commit()
    r = await api.post(
        f"{STORE}/confirm", json={"ids": [str(one.id), str(two.id)]}, headers=w.shop.headers
    )
    assert r.status_code == 422 and code(r) == "too_many_orders"
    book = await api.post(
        "/api/v1/orders",
        json={"buyer_phone": "22 111 111", "items": [{"name": "A", "qty": 1, "unit_price": "10"}]},
        headers=w.shop.headers,
    )
    r = await api.post(
        f"{STORE}/confirm", json={"ids": [book.json()["order"]["id"]]}, headers=w.shop.headers
    )
    assert r.json()["skipped"] == [{"id": book.json()["order"]["id"], "code": "not_a_market_order"}]


async def test_the_packing_list_groups_confirmed_orders(api, session, world):
    w = world
    await add_photo(session, w.product, w.shop.user_id)
    a = await place(session, w, (w.product, M, 1), steps=("confirmed",), reference="ORD-PACK01")
    b = await place(
        session,
        w,
        (w.product, M, 2),
        (w.product, L, 1),
        steps=("confirmed",),
        reference="ORD-PACK02",
    )
    await place(session, w, (w.product, M, 5))  # pending: not to prepare yet
    await place(session, w, (w.product, M, 5), steps=("confirmed", "shipped"))  # already gone
    r = await api.get(f"{STORE}/packing", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    packing = r.json()
    assert packing["orders_count"] == 2 and packing["units"] == 4 and packing["truncated"] is False
    rows = {tuple(sorted(i["options"].items())): i for i in packing["items"]}
    m_row = rows[tuple(sorted(M.items()))]
    assert m_row["quantity"] == 3 and m_row["orders"] == ["ORD-PACK01", "ORD-PACK02"]
    assert m_row["name"] == "Robe lin beige" and m_row["product_id"] == str(w.product.id)
    assert m_row["photo"]["url"]
    l_row = rows[tuple(sorted(L.items()))]
    assert l_row["quantity"] == 1 and l_row["orders"] == ["ORD-PACK02"]
    session.add(Setting(key="store_orders_packing_max", value=1))
    await session.commit()
    small = (await api.get(f"{STORE}/packing", headers=w.shop.headers)).json()
    assert small["truncated"] is True and small["orders_count"] == 1
    assert {a.reference, b.reference} >= set(small["items"][0]["orders"])


async def test_the_list_holds_only_the_stores_own_orders(
    api, session, signup, verified_stores, world
):
    w = world
    mine = await place(session, w)
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    theirs = await make_market_order(
        session,
        store_profile_id=other.profile.id,
        store_user_id=other.user_id,
        buyer_user_id=w.buyer_id,
        lines=[
            (
                await make_product(
                    session, other.profile.id, other.user_id, stock={("beige", "m"): 3}
                ),
                M,
                1,
            )
        ],
    )
    page = await listing(api, w)
    assert ids(page) == {str(mine.id)} and page["counts"]["all"] == 1
    r = await api.get(STORE, headers=other.headers)
    assert ids(r.json()) == {str(theirs.id)}


async def test_the_search_takes_percent_and_underscore_literally(api, session, world):
    w = world
    await place(session, w, reference="ORD-AB_CD1")
    await place(session, w, reference="ORD-ABXCD2")
    assert len(ids(await listing(api, w, q="%"))) == 0
    assert len(ids(await listing(api, w, q="AB_CD"))) == 1
    assert len(ids(await listing(api, w, q="ab_cd"))) == 1  # the case does not matter
