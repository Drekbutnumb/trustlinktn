"""Holes of the orders pages (2026-10-16): an order a store typed waits for its buyer's
confirmation ("À vous" counts it, `next_action: confirm`), the time a Marché order has left before
it cancels itself, the buyer's "Mon reçu" once the store issued the receipt, the store's private
note as a flag on its board card. Facts only; the note never leaves the store, the receipt never
reaches another account. People and stores are invented."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models.commerce import Order
from app.models.users import User
from tests.db.market_world import API, buyer, code
from tests.db.store_order_world import STORE, World, make_world, place

pytestmark = pytest.mark.integration


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores)


async def typed_order(session, w: World, *, status: str = "pending_confirmation") -> Order:
    """An order the store typed in its order book for the buyer's number (no account linked)."""
    phone = await session.scalar(select(User.phone_identifier_id).where(User.id == w.buyer_id))
    order = Order(
        reference=f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=w.shop.profile.id,
        seller_user_id=w.shop.user_id,
        buyer_identifier_id=phone,
        items=[
            {"name": "Sac cuir", "size": None, "color": "noir", "qty": 1, "unit_price": "45.000"}
        ],
        total=Decimal("45.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source="book",
        status=status,
    )
    session.add(order)
    await session.commit()
    return order


async def mine(api, w: World, **params) -> list[dict]:
    r = await api.get(f"{API}/me/orders", params=params, headers=w.buyer_headers)
    assert r.status_code == 200, r.text
    return r.json()


async def summary(api, w: World) -> dict:
    r = await api.get(f"{API}/me/orders/summary", headers=w.buyer_headers)
    assert r.status_code == 200, r.text
    return r.json()


async def test_a_typed_order_waits_for_its_buyer_then_leaves_a_vous(api, session, world):
    w = world
    order = await typed_order(session, w)
    [card] = await mine(api, w)
    assert card["source"] == "book" and card["next_action"] == "confirm"
    assert card["buyer_confirmed"] is False and card["confirm_by"] is None
    # "À vous" counts it, in the list's group and in the four facts
    assert [c["id"] for c in await mine(api, w, tab="to_do")] == [str(order.id)]
    assert await mine(api, w, tab="on_the_way") == []
    assert (await summary(api, w))["to_do"] == 1

    r = await api.post(f"{API}/me/orders/{order.id}/confirm", headers=w.buyer_headers)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["status"] == "confirmed" and out["buyer_confirmed"] is True
    assert out["next_action"] is None
    assert await mine(api, w, tab="to_do") == []
    # confirmed, not shipped yet: the store prepares it ("En attente"), not "En route"
    assert [c["id"] for c in await mine(api, w, tab="waiting")] == [str(order.id)]
    assert await mine(api, w, tab="on_the_way") == []
    assert (await summary(api, w))["to_do"] == 0
    # confirming twice changes nothing
    again = await api.post(f"{API}/me/orders/{order.id}/confirm", headers=w.buyer_headers)
    assert again.status_code == 200 and again.json()["status"] == "confirmed"


async def test_a_cancelled_typed_order_is_not_offered_and_cannot_be_confirmed(
    api, session, signup, world
):
    w = world
    order = await typed_order(session, w, status="cancelled")
    [card] = await mine(api, w)
    assert card["next_action"] is None
    r = await api.post(f"{API}/me/orders/{order.id}/confirm", headers=w.buyer_headers)
    assert r.status_code == 400 and code(r) == "order_cancelled"
    # another account never reaches an order typed for someone else's number
    waiting = await typed_order(session, w)
    other, _ = await buyer(session, signup)
    r = await api.post(f"{API}/me/orders/{waiting.id}/confirm", headers=other)
    assert r.status_code == 404


async def test_the_store_has_until_confirm_by(api, session, world):
    w = world
    order = await place(session, w, created_ago=timedelta(hours=5))
    detail = (await api.get(f"{API}/me/orders/{order.id}", headers=w.buyer_headers)).json()
    assert detail["next_action"] == "cancel_possible"
    due = datetime.fromisoformat(detail["confirm_by"])
    assert abs(due - (order.created_at + timedelta(hours=24))) < timedelta(seconds=1)
    # the store's view says the same moment
    store = (await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)).json()
    assert datetime.fromisoformat(store["confirm_by"]) == due
    # once confirmed, no clock any more
    r = await api.post(f"{STORE}/{order.id}/confirm", json={}, headers=w.shop.headers)
    assert r.status_code == 200, r.text
    detail = (await api.get(f"{API}/me/orders/{order.id}", headers=w.buyer_headers)).json()
    assert detail["confirm_by"] is None


async def test_my_receipt_once_the_store_issued_it(api, session, signup, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    url = f"{API}/me/orders/{order.id}/receipt"
    r = await api.get(url, headers=w.buyer_headers)
    assert r.status_code == 404 and code(r) == "no_receipt"
    [card] = await mine(api, w)
    assert card["receipt_number"] is None
    store_view = f"{STORE}/{order.id}"
    assert (await api.get(store_view, headers=w.shop.headers)).json()["receipt_number"] is None

    issued = await api.post(f"{API}/orders/{order.id}/receipt", headers=w.shop.headers)
    assert issued.status_code == 200, issued.text
    number = issued.json()["receipt_number"]
    # the store's order page shows the number from now on
    assert (await api.get(store_view, headers=w.shop.headers)).json()["receipt_number"] == number
    r = await api.get(url, headers=w.buyer_headers)
    assert r.status_code == 200, r.text
    mine_ = r.json()
    assert mine_["receipt_number"] == number and mine_["pdf_url"]
    assert mine_["verify_url"].endswith(f"/r/{number}")
    [card] = await mine(api, w)
    assert card["receipt_number"] == number
    # the receipt is the buyer's and the store's only
    other, _ = await buyer(session, signup)
    assert (await api.get(url, headers=other)).status_code == 404

    # a number issued without a rendered file: the number and its check, no link
    bare = await place(session, w, steps=("confirmed",))
    bare.receipt_number, bare.receipt_issued_at = "R-000001-DEMO01", datetime.now(UTC)
    await session.commit()
    out = (await api.get(f"{API}/me/orders/{bare.id}/receipt", headers=w.buyer_headers)).json()
    assert out["receipt_number"] == "R-000001-DEMO01" and out["pdf_url"] is None


async def test_the_private_note_is_a_flag_on_the_board_card(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))

    async def card() -> dict:
        r = await api.get(f"{STORE}/board", headers=w.shop.headers)
        assert r.status_code == 200, r.text
        prep = next(c for c in r.json()["columns"] if c["key"] == "to_prepare")
        return next(i for i in prep["items"] if i["id"] == str(order.id))

    assert (await card())["has_note"] is False
    note = f"{STORE}/{order.id}/note"
    r = await api.put(note, json={"text": "appeler avant 17 h"}, headers=w.shop.headers)
    assert r.status_code == 200, r.text
    row = await card()
    assert row["has_note"] is True and "17 h" not in str(row)  # a flag, never the text
    # the buyer never sees the note
    detail = (await api.get(f"{API}/me/orders/{order.id}", headers=w.buyer_headers)).json()
    assert "17 h" not in str(detail)
    await api.put(note, json={"text": "  "}, headers=w.shop.headers)
    assert (await card())["has_note"] is False
