"""The buyer's data inside an order (ORD-6) and "how it went" on the store's side (REV-2): the phone
and the address are displayed to the store of a confirmed order only, until `access_until`, each
display logged for the buyer; the buyer's record is read inside a confirmed order only and logged;
both "how it went" answers show at the same time."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.commerce import Order, OrderContactView, OrderEvent
from app.models.identity import Identifier
from app.models.users import User
from app.services.identity.service import IdentityService
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store
from tests.db.store_order_factory import (
    BUYER_ADDRESS,
    BUYER_NAME,
    BUYER_PHONE2,
    make_market_order,
)
from tests.db.store_order_world import (
    STORE,
    World,
    act,
    fresh,
    make_world,
    place,
    told,
)


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores)


async def contact(api, w: World, order: Order, field: str, headers: dict | None = None):
    return await api.post(
        f"{STORE}/{order.id}/contact", json={"field": field}, headers=headers or w.shop.headers
    )


async def views(session, order: Order) -> list[tuple[str, object]]:
    rows = await session.scalars(
        select(OrderContactView)
        .where(OrderContactView.order_id == order.id)
        .order_by(OrderContactView.id)
    )
    return [(v.field, v.viewer_user_id) for v in rows]


async def buyer_phone(session, w: World) -> str:
    user = await session.get_one(User, w.buyer_id)
    ident = await session.get_one(Identifier, user.phone_identifier_id)
    return IdentityService(session, get_crypto()).reveal(ident)


async def detail(api, w: World, order: Order) -> dict:
    r = await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- the phone and the address ----------


async def test_the_contact_is_closed_until_the_store_confirms(api, session, world):
    w = world
    order = await place(session, w)
    r = await contact(api, w, order, "phone")
    assert r.status_code == 403 and code(r) == "contact_closed"
    assert (await detail(api, w, order))["contact_open"] is False
    assert await views(session, order) == []
    await act(api, w, order, "confirm")
    assert (await detail(api, w, order))["contact_open"] is True


async def test_the_phone_and_the_address_are_displayed_and_logged(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    phone = await contact(api, w, order, "phone")
    assert phone.status_code == 200, phone.text
    assert phone.json() == {
        "field": "phone",
        "value": await buyer_phone(session, w),
        "recipient": None,
        "phone2": BUYER_PHONE2,
    }
    assert phone.json()["value"].startswith("+216")
    address = await contact(api, w, order, "address")
    assert address.json() == {
        "field": "address",
        "value": BUYER_ADDRESS,
        "recipient": BUYER_NAME,
        "phone2": None,
    }
    await contact(api, w, order, "phone")  # every display is a row, even the same one again
    assert await views(session, order) == [
        ("phone", w.shop.user_id),
        ("address", w.shop.user_id),
        ("phone", w.shop.user_id),
    ]
    assert (await contact(api, w, order, "email")).status_code == 422


async def test_the_detail_never_carries_the_contact(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    phone = await buyer_phone(session, w)
    r = await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)
    body = r.text
    for secret in (BUYER_ADDRESS, BUYER_NAME, BUYER_PHONE2, phone, phone.lstrip("+")[-8:]):
        assert secret not in body, secret
    data = r.json()
    assert data["delivery"] == {
        "mode": "carrier",
        "governorate": "ariana",
        "city": "Ariana",
        "note": "Sonner deux fois",
        "expected_on": order.expected_on.isoformat(),
    }
    listing_text = (await api.get(STORE, headers=w.shop.headers)).text
    for secret in (BUYER_ADDRESS, BUYER_NAME, BUYER_PHONE2, phone):
        assert secret not in listing_text, secret


async def test_the_contact_closes_after_the_window(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))
    await act(api, w, order, "delivered")
    assert (await contact(api, w, order, "phone")).status_code == 200
    data = await detail(api, w, order)
    assert data["contact_open"] is True and data["contact_until"] is not None
    assert data["buyer_record"] is not None
    await session.execute(
        update(Order)
        .where(Order.id == order.id)
        .values(access_until=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    r = await contact(api, w, order, "phone")
    assert r.status_code == 403 and code(r) == "contact_closed"
    after = await detail(api, w, order)
    assert after["contact_open"] is False and after["buyer_record"] is None


async def test_the_window_follows_the_delivery_when_access_until_is_not_set(api, session, world):
    """A parcel the buyer's own answer moved to delivered has no `access_until`: the window is the
    delivery + `order_contact_access_days`."""
    w = world
    order = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    await session.execute(
        update(Order)
        .where(Order.id == order.id)
        .values(access_until=None, delivered_at=datetime.now(UTC) - timedelta(days=13))
    )
    await session.commit()
    assert (await contact(api, w, order, "phone")).status_code == 200
    await session.execute(
        update(Order)
        .where(Order.id == order.id)
        .values(delivered_at=datetime.now(UTC) - timedelta(days=15))
    )
    await session.commit()
    assert (await contact(api, w, order, "phone")).status_code == 403


async def test_no_contact_for_a_declined_a_cancelled_or_a_book_order(api, session, world):
    w = world
    declined = await place(session, w)
    await act(api, w, declined, "decline", {"reason": "other"})
    cancelled = await place(session, w, steps=("confirmed", "cancelled"))
    for order in (declined, cancelled):
        r = await contact(api, w, order, "phone")
        assert r.status_code == 403 and code(r) == "contact_closed"
    book = await api.post(
        "/api/v1/orders",
        json={"buyer_phone": "22 111 111", "items": [{"name": "A", "qty": 1, "unit_price": "10"}]},
        headers=w.shop.headers,
    )
    r = await api.post(
        f"{STORE}/{book.json()['order']['id']}/contact",
        json={"field": "phone"},
        headers=w.shop.headers,
    )
    assert r.status_code == 422 and code(r) == "not_a_market_order"


async def test_a_pickup_has_no_address_to_display(api, session, world):
    w = world
    order = await place(session, w, mode="pickup", steps=("confirmed",))
    r = await contact(api, w, order, "address")
    assert r.status_code == 200
    assert r.json() == {"field": "address", "value": None, "recipient": None, "phone2": None}
    assert await views(session, order) == []  # nothing was shown: nothing to log
    assert (await contact(api, w, order, "phone")).status_code == 200
    assert await views(session, order) == [("phone", w.shop.user_id)]


async def test_another_store_cannot_read_the_contact(api, session, signup, verified_stores, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    other = await open_store(session, signup, verified_stores, name="Autre")
    r = await contact(api, w, order, "phone", headers=other.headers)
    assert r.status_code == 404
    assert await views(session, order) == []
    r = await contact(api, w, order, "phone", headers=w.buyer_headers)  # the buyer has no store
    assert r.status_code == 404 and code(r) == "no_store"


# ---------- the buyer's record ----------


async def test_the_record_is_read_inside_a_confirmed_order_and_logged(api, session, world):
    w = world
    now = datetime.now(UTC)
    # the buyer's other orders, at this store and at others: received, returned, refused, not
    # picked up, one that went well (both answers shown), one that is still open
    received = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    went_well = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    returned = await place(session, w, steps=("confirmed", "shipped", "returned"))
    session.add(
        OrderEvent(
            order_id=returned.id,
            status="returned",
            actor_user_id=w.buyer_id,
            note="contested by the buyer: the courier never called",
        )
    )
    await place(session, w, steps=("confirmed", "shipped", "refused"))
    await place(session, w, mode="pickup", steps=("confirmed", "not_picked_up"))
    await place(session, w, steps=("confirmed",))
    for o in (received, went_well):
        await session.execute(update(Order).where(Order.id == o.id).values(buyer_received_at=now))
    await session.execute(
        update(Order)
        .where(Order.id == went_well.id)
        .values(store_went_well=True, as_pictured=True, outcome_shown_at=now)
    )
    this = await place(session, w)
    await session.commit()
    # not confirmed yet: no record
    assert (await detail(api, w, this))["buyer_record"] is None
    assert await views(session, this) == []
    await act(api, w, this, "confirm")
    data = await detail(api, w, this)
    assert data["buyer_record"] == {
        "orders_received": 2,
        "orders_returned": 2,  # returned, refused at the door
        "not_picked_up": 1,
        "went_well": 1,
        "contested": 1,  # the buyer's answer to the returned one (her words are in its steps)
    }
    await detail(api, w, this)
    assert await views(session, this) == [("record", w.shop.user_id), ("record", w.shop.user_id)]


async def test_the_record_counts_other_stores_orders_too_and_never_names_them(
    api, session, signup, verified_stores, world
):
    w = world
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    product = await make_product(
        session, other.profile.id, other.user_id, stock={("beige", "m"): 4}
    )
    elsewhere = await make_market_order(
        session,
        store_profile_id=other.profile.id,
        store_user_id=other.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(product, {"colour": "beige", "size_clothes": "m"}, 1)],
        steps=("confirmed", "shipped", "returned"),
    )
    this = await place(session, w, steps=("confirmed",))
    r = await api.get(f"{STORE}/{this.id}", headers=w.shop.headers)
    assert r.json()["buyer_record"]["orders_returned"] == 1
    assert elsewhere.reference not in r.text and str(other.profile.id) not in r.text


async def test_no_record_for_a_declined_order_or_a_book_order_without_the_buyer(
    api, session, world
):
    w = world
    declined = await place(session, w)
    await act(api, w, declined, "decline", {"reason": "other"})
    assert (await detail(api, w, declined))["buyer_record"] is None
    book = await api.post(
        "/api/v1/orders",
        json={"buyer_phone": "22 111 111", "items": [{"name": "A", "qty": 1, "unit_price": "10"}]},
        headers=w.shop.headers,
    )
    r = await api.get(f"{STORE}/{book.json()['order']['id']}", headers=w.shop.headers)
    assert r.json()["buyer_record"] is None and r.json()["contact_open"] is False


# ---------- how it went, the store's side ----------


async def delivered_and_received(session, w: World, **kw) -> Order:
    order = await place(session, w, steps=("confirmed", "shipped", "delivered"), **kw)
    await session.execute(
        update(Order).where(Order.id == order.id).values(buyer_received_at=datetime.now(UTC))
    )
    await session.commit()
    return order


async def test_the_store_answers_after_the_buyer_received(api, session, world):
    w = world
    sent = await place(session, w, steps=("confirmed", "shipped", "delivered"))
    r = await act(api, w, sent, "went-well", {"yes": True}, ok=False)
    assert r.status_code == 409 and code(r) == "not_received_yet"  # the buyer has not answered
    pending = await place(session, w)
    r = await act(api, w, pending, "went-well", {"yes": True}, ok=False)
    assert r.status_code == 409 and code(r) == "not_received_yet"
    order = await delivered_and_received(session, w)
    item = await detail(api, w, order)
    assert item["next_action"] == "answer_how_it_went" and "went_well" in item["actions"]
    r = await act(api, w, order, "went-well", {"yes": True})
    out = r.json()
    assert out["shown"] is False and out["claim_draft"] is None
    assert out["order"]["next_action"] is None
    data = await detail(api, w, order)
    assert data["how_it_went"] == {"mine": True, "theirs": None, "shown": False, "auto": False}
    again = await act(api, w, order, "went-well", {"yes": False}, ok=False)
    assert again.status_code == 409 and code(again) == "already_answered"
    assert not await told(session, w.buyer_id, "order.outcome_shown")


async def test_both_answers_show_together(api, session, world):
    """The store never sees the buyer's answer before its own: they show when both are in."""
    w = world
    order = await delivered_and_received(session, w)
    await session.execute(
        update(Order)
        .where(Order.id == order.id)
        .values(as_pictured=False, as_pictured_at=datetime.now(UTC))
    )
    await session.commit()
    hidden = (await detail(api, w, order))["how_it_went"]
    assert hidden == {"mine": None, "theirs": None, "shown": False, "auto": False}
    out = (await act(api, w, order, "went-well", {"yes": True})).json()
    assert out["shown"] is True
    shown = (await detail(api, w, order))["how_it_went"]
    assert shown == {"mine": True, "theirs": False, "shown": True, "auto": False}
    assert await told(session, w.buyer_id, "order.outcome_shown") == [{"order_id": str(order.id)}]
    row = await fresh(session, order)
    assert row.outcome_shown_at is not None and row.store_answered_at is not None


async def test_a_problem_answer_comes_with_a_claim_draft_and_logs_the_phone(api, session, world):
    w = world
    order = await delivered_and_received(session, w, reference="ORD-DRAFT1")
    r = await act(api, w, order, "went-well", {"yes": False})
    out = r.json()
    draft = out["claim_draft"]
    assert draft["direction"] == "seller_to_buyer" and draft["type"] is None
    assert draft["target"] == {"type": "phone", "value": await buyer_phone(session, w)}
    assert draft["target_display"].startswith("+216 ")
    assert draft["order_id"] == str(order.id) and draft["order_reference"] == "ORD-DRAFT1"
    assert draft["amount"] == "96.000" and draft["incident_date"]
    assert "ORD-DRAFT1" in draft["title"] and "ORD-DRAFT1" in draft["text"]
    assert "Marché" in draft["text"]
    # a problem is not a mark: no label on the buyer; the number shown was logged
    for label in ("scam", "fraud", "arnaque"):
        assert label not in r.text.lower()
    assert await views(session, order) == [("phone", w.shop.user_id)]
    assert (await detail(api, w, order))["how_it_went"]["mine"] is False


async def test_no_claim_draft_once_the_contact_window_is_closed(api, session, world):
    w = world
    order = await delivered_and_received(session, w)
    await session.execute(
        update(Order)
        .where(Order.id == order.id)
        .values(access_until=datetime.now(UTC) - timedelta(hours=1))
    )
    await session.commit()
    out = (await act(api, w, order, "went-well", {"yes": False})).json()
    assert out["claim_draft"] is None  # the answer is kept; the number is not shown any more
    assert await views(session, order) == []


async def test_how_it_went_is_for_marche_orders(api, session, world):
    w = world
    book = await api.post(
        "/api/v1/orders",
        json={"buyer_phone": "22 111 111", "items": [{"name": "A", "qty": 1, "unit_price": "10"}]},
        headers=w.shop.headers,
    )
    r = await api.post(
        f"{STORE}/{book.json()['order']['id']}/went-well",
        json={"yes": True},
        headers=w.shop.headers,
    )
    assert r.status_code == 422 and code(r) == "not_a_market_order"


async def test_a_buyer_of_another_account_is_not_the_store(api, session, signup, world):
    """The routes are the store's: the buyer's own token never reads a store's order."""
    w = world
    order = await place(session, w, steps=("confirmed",))
    other_headers, _ = await buyer(session, signup)
    r = await api.get(f"{STORE}/{order.id}", headers=other_headers)
    assert r.status_code == 404 and code(r) == "no_store"
    r = await api.get(f"{STORE}/{order.id}", headers=w.buyer_headers)
    assert r.status_code == 404 and code(r) == "no_store"
