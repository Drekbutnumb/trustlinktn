"""The buyer's side of an order (ORD-4, ORD-7, REV-2 buyer part): the list and its groups, the four
facts, one order with what the buyer gave, the steps, who looked at the data and how it went;
cancelling until the store confirms, "comme sur la photo ?", contesting a miss. Hard rules: the
answers about the order stay hidden from the store until both are in, nothing here ranks or labels
a buyer, another account never sees an order."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models.catalogue import ProductVariant
from app.models.commerce import Order, OrderContactView, OrderEvent
from app.models.community import Media
from app.models.images import Notification
from app.models.system import Setting
from app.models.users import User
from app.services.order_flow import maybe_reveal, move
from tests.db.catalogue_factory import make_product
from tests.db.market_world import add_photo, buyer, code, open_store, relax_limits
from tests.db.orders_world import API, order_body, put_order, unlock

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, chic):
    return await make_product(
        session, chic.profile.id, chic.user_id, stock={("beige", "m"): 10, ("beige", "l"): 10}
    )


async def free_buyer(session, signup, store):
    headers, user_id = await buyer(session, signup)
    await unlock(session, user_id, store)
    return headers, user_id


async def advance(session, order_id: str, *steps: str, actor: uuid.UUID) -> Order:
    order = await session.get(Order, uuid.UUID(order_id))
    for step in steps:
        await move(session, order, step, actor_user_id=actor)
    await session.commit()
    return order


async def get_order(api, headers, order_id):
    r = await api.get(f"{API}/me/orders/{order_id}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def listing(api, headers, **params):
    r = await api.get(f"{API}/me/orders", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def test_the_list_has_the_cards_and_the_groups(api, session, signup, chic, robe):
    headers, user_id = await buyer(session, signup)
    finished = await unlock(session, user_id, chic)  # a received order of the order book
    # a book order, recorded by a store for this phone, shows next to the Marché ones
    book = Order(
        reference="ORD-BOOK01",
        store_profile_id=chic.profile.id,
        seller_user_id=chic.user_id,
        buyer_identifier_id=await session.scalar(
            select(Order.buyer_identifier_id).where(Order.buyer_user_id == user_id)
        ),
        items=[
            {"name": "Sac cuir", "size": None, "color": "noir", "qty": 1, "unit_price": "45.000"}
        ],
        total=Decimal("45.000"),
        confirm_token="tok-book-1",
        status="shipped",
        delivery_company="ColisExpress",
        tracking_number="CX123",
    )
    session.add(book)
    await session.commit()
    waiting = await put_order(api, headers, order_body(chic, robe, quantity=2))
    arrived = await put_order(
        api, headers, order_body(chic, robe, {"colour": "beige", "size_clothes": "l"})
    )
    await advance(session, arrived["id"], "confirmed", "shipped", "delivered", actor=chic.user_id)

    items = await listing(api, headers)
    assert [i["reference"] for i in items][:2] == [arrived["reference"], waiting["reference"]]
    by_ref = {i["reference"]: i for i in items}
    card = by_ref[waiting["reference"]]
    assert card["source"] == "market" and card["status"] == "pending_confirmation"
    assert card["status_name"] == {"fr": "Passée", "ar": "مُرسلة", "en": "Placed"}
    assert card["store"]["name"] == "Chic Store" and card["store"]["profile_id"] == str(
        chic.profile.id
    )
    assert card["store"]["slug"] == "chic-store" and card["store"]["platform"] == "instagram"
    assert card["lines_summary"] == {"first_name": "Robe lin beige", "count": 1, "photo": None}
    assert card["total"] == "185.000" and card["currency"] == "TND"  # 2 x 89 + 7 for the courier
    assert card["next_action"] == "cancel_possible" and card["tracking_number"] is None
    assert card["last_event"]["status"] == "pending_confirmation"
    assert card["expected_on"] is not None
    assert by_ref[arrived["reference"]]["next_action"] == "answer_received"
    assert by_ref[arrived["reference"]]["last_event"]["status"] == "delivered"
    old = by_ref["ORD-BOOK01"]
    assert old["source"] == "book" and old["next_action"] is None
    assert old["lines_summary"] == {"first_name": "Sac cuir", "count": 1, "photo": None}
    assert old["tracking_number"] == "CX123" and old["expected_on"] is None

    # the groups: what waits for the buyer, what is on its way, what is over
    assert {i["reference"] for i in await listing(api, headers, tab="to_do")} == {
        arrived["reference"]
    }
    # not shipped yet: the store's move ("En attente"), never "En route"
    assert {i["reference"] for i in await listing(api, headers, tab="waiting")} == {
        waiting["reference"]
    }
    on_the_way = {i["reference"] for i in await listing(api, headers, tab="on_the_way")}
    assert on_the_way == {"ORD-BOOK01"}  # shipped
    assert {i["reference"] for i in await listing(api, headers, tab="done")} == {finished.reference}
    # search: a product, a store, a reference; nothing else
    assert len(await listing(api, headers, q="robe lin")) == 2
    assert [i["reference"] for i in await listing(api, headers, q="sac cuir")] == ["ORD-BOOK01"]
    assert len(await listing(api, headers, q="chic")) == 4
    assert [i["reference"] for i in await listing(api, headers, q=waiting["reference"][4:])] == [
        waiting["reference"]
    ]
    assert await listing(api, headers, q="zzz") == []
    assert await listing(api, headers, q="%") == []  # a wildcard is just a character
    # the list is the buyer's: another account sees nothing
    other, _ = await buyer(session, signup)
    assert await listing(api, other) == []
    assert (await api.get(f"{API}/me/orders/{waiting['id']}", headers=other)).status_code == 404


async def test_the_four_facts_above_the_list(api, session, signup, chic, robe):
    headers, user_id = await free_buyer(session, signup, chic)
    placed = await put_order(api, headers, order_body(chic, robe))
    on_road = await put_order(api, headers, order_body(chic, robe, quantity=2))
    done = await put_order(api, headers, order_body(chic, robe))
    delivered = await put_order(api, headers, order_body(chic, robe))
    await advance(session, on_road["id"], "confirmed", "shipped", actor=chic.user_id)
    await advance(session, done["id"], "cancelled", actor=user_id)
    await advance(session, delivered["id"], "confirmed", "shipped", "delivered", actor=chic.user_id)
    r = await api.get(f"{API}/me/orders/summary", headers=headers)
    assert r.status_code == 200, r.text
    summary = r.json()
    # the unlock order (a received book order) is "done" too
    assert summary["all"] == 5 and summary["to_do"] == 1
    # placed, not confirmed yet: "En attente"; shipped: "En route"
    assert summary["waiting"] == 1 and summary["on_the_way"] == 1 and summary["done"] == 2
    # the cash to prepare: the confirmed and shipped orders only (178 + 7 = 185)
    assert summary["to_pay_on_delivery"] == "185.000"
    # the nearest day of an order still open
    assert summary["next_expected_on"] == min(placed["expected_on"], on_road["expected_on"])


async def test_one_order_shows_the_data_the_steps_and_who_looked(api, session, signup, chic, robe):
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe))
    order = await advance(session, out["id"], "confirmed", "shipped", actor=chic.user_id)
    order.tracking_number = "CX99887"
    session.add(OrderContactView(order_id=order.id, viewer_user_id=chic.user_id, field="phone"))
    session.add(OrderContactView(order_id=order.id, viewer_user_id=chic.user_id, field="record"))
    await session.commit()
    detail = await get_order(api, headers, out["id"])
    assert [s["status"] for s in detail["steps"]] == [
        "pending_confirmation",
        "confirmed",
        "shipped",
    ]
    assert [v["field"] for v in detail["contact_views"]] == [
        "phone",
        "record",
    ]  # what was displayed
    assert detail["tracking_number"] == "CX99887" and detail["next_action"] is None
    assert detail["delivery"]["address"].startswith("12 rue des Jasmins")
    assert detail["can_cancel"] is False
    # the status history shows dates only: the store's notes stay private
    assert all(h["note"] is None for h in detail["history"])
    # how it went stays closed until both answered
    order.as_pictured, order.as_pictured_at = True, datetime.now(UTC)
    order.store_went_well = True
    await session.commit()
    assert (await get_order(api, headers, out["id"]))["how_it_went"] == {
        "mine": True,
        "theirs": None,
        "shown": False,
    }
    order.outcome_shown_at = datetime.now(UTC)
    await session.commit()
    assert (await get_order(api, headers, out["id"]))["how_it_went"] == {
        "mine": True,
        "theirs": True,
        "shown": True,
    }
    # the buyer's phone is never in what the buyer reads about the order's contact log
    assert "+216" not in str(detail)


async def test_a_book_order_has_the_same_shape(api, session, signup, chic):
    headers, user_id = await buyer(session, signup)
    phone = await session.scalar(select(User.phone_identifier_id).where(User.id == user_id))
    book = Order(
        reference="ORD-BOOK02",
        store_profile_id=chic.profile.id,
        seller_user_id=chic.user_id,
        buyer_identifier_id=phone,
        items=[
            {"name": "Sac cuir", "size": "M", "color": "noir", "qty": 2, "unit_price": "45.000"}
        ],
        total=Decimal("90.000"),
        confirm_token="tok-book-2",
        city="Sfax",
    )
    session.add(book)
    await session.commit()
    detail = await get_order(api, headers, str(book.id))
    assert detail["source"] == "book" and detail["delivery"]["city"] == "Sfax"
    assert detail["delivery"]["address"] is None and detail["delivery"]["mode"] is None
    assert detail["lines"] == [
        {
            "id": None,
            "product_id": None,
            "name": "Sac cuir",
            "options": {"size": "M", "color": "noir"},
            "unit_price": "45.000",
            "quantity": 2,
            "line_total": "90.000",
            "photo": None,
        }
    ]
    # typed by the store for her number and not confirmed by her yet: it waits for her
    assert detail["can_cancel"] is False and detail["next_action"] == "confirm"


async def test_the_buyer_cancels_until_the_store_confirms(api, session, signup, chic, robe):
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe, quantity=3))
    before = await session.scalar(
        select(ProductVariant.stock).where(
            ProductVariant.product_id == robe.id,
            ProductVariant.options["size_clothes"].astext == "m",
        )
    )
    other, _ = await buyer(session, signup)
    assert (await api.post(f"{API}/me/orders/{out['id']}/cancel", headers=other)).status_code == 404
    r = await api.post(f"{API}/me/orders/{out['id']}/cancel", headers=headers)
    assert r.status_code == 200, r.text
    done = r.json()
    assert done["status"] == "cancelled" and done["can_cancel"] is False
    assert [s["status"] for s in done["steps"]] == ["pending_confirmation", "cancelled"]
    assert done["next_action"] is None
    stock = await session.scalar(
        select(ProductVariant.stock)
        .where(
            ProductVariant.product_id == robe.id,
            ProductVariant.options["size_clothes"].astext == "m",
        )
        .execution_options(populate_existing=True)
    )
    assert stock == before + 3  # back on sale
    told = list(
        await session.scalars(select(Notification).where(Notification.kind == "order.cancelled"))
    )
    assert len(told) == 1 and told[0].user_id == chic.user_id
    # cancelled once: a second cancel is not a move
    assert (
        await api.post(f"{API}/me/orders/{out['id']}/cancel", headers=headers)
    ).status_code == 400
    # once the store confirmed, it is no longer free to cancel
    again = await put_order(api, headers, order_body(chic, robe))
    await advance(session, again["id"], "confirmed", actor=chic.user_id)
    r = await api.post(f"{API}/me/orders/{again['id']}/cancel", headers=headers)
    assert r.status_code == 400 and code(r) == "invalid_transition"


async def test_received_then_as_pictured_and_both_answers_show_together(
    api, session, signup, chic, robe
):
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe))
    url = f"{API}/me/orders/{out['id']}/as-pictured"
    # not received yet: the question is not asked
    r = await api.post(url, json={"yes": True}, headers=headers)
    assert r.status_code == 409 and code(r) == "not_received_yet"
    await advance(session, out["id"], "confirmed", "shipped", "delivered", actor=chic.user_id)
    r = await api.post(f"{API}/me/orders/{out['id']}/received", headers=headers)
    assert r.status_code == 200 and r.json()["next_action"] == "answer_as_pictured"
    r = await api.post(url, json={"yes": True}, headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["claim_draft"] is None
    assert body["order"]["how_it_went"] == {"mine": True, "theirs": None, "shown": False}
    assert body["order"]["next_action"] is None
    # the store is told the parcel arrived, never what the buyer answered: it answers without
    # knowing, so nobody answers in revenge
    kinds = set(
        await session.scalars(select(Notification.kind).where(Notification.user_id == chic.user_id))
    )
    assert kinds == {"order.placed", "order.received"}
    # once only
    again = await api.post(url, json={"yes": False}, headers=headers)
    assert again.status_code == 409 and code(again) == "already_answered"
    # the store answers: both show at the same time (the store side calls maybe_reveal)
    order = await session.get(Order, uuid.UUID(out["id"]))
    order.store_went_well = True
    assert maybe_reveal(order) is True
    await session.commit()
    shown = (await get_order(api, headers, out["id"]))["how_it_went"]
    assert shown == {"mine": True, "theirs": True, "shown": True}


async def test_no_gives_a_claim_draft_and_counts_for_nothing(api, session, signup, chic, robe):
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe, quantity=2))
    await advance(session, out["id"], "confirmed", "shipped", "delivered", actor=chic.user_id)
    await api.post(f"{API}/me/orders/{out['id']}/received", headers=headers)
    r = await api.post(
        f"{API}/me/orders/{out['id']}/as-pictured", json={"yes": False}, headers=headers
    )
    assert r.status_code == 200, r.text
    draft = r.json()["claim_draft"]
    assert draft["direction"] == "buyer_to_seller" and draft["type"] is None
    assert draft["target"] == {"type": "profile", "value": chic.profile.url}
    assert draft["order_id"] == out["id"] and draft["order_reference"] == out["reference"]
    assert draft["amount"] == "185.000"
    assert "Robe lin beige x2" in draft["text"] and "pas comme sur les photos" in draft["text"]
    assert "arnaque" not in draft["text"].lower()
    assert draft["required_evidence"] == [["item_photo", "unboxing_video"]]
    order = await session.get(Order, uuid.UUID(out["id"]))
    assert order.as_pictured is False and order.outcome_shown_at is None


async def test_the_parcel_photo_must_be_a_ready_unattached_upload_of_the_buyer(
    api, session, signup, chic, robe
):
    headers, user_id = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe))
    await advance(session, out["id"], "confirmed", "shipped", "delivered", actor=chic.user_id)
    await api.post(f"{API}/me/orders/{out['id']}/received", headers=headers)
    url = f"{API}/me/orders/{out['id']}/as-pictured"

    def media(uploader, **fields):
        m = Media(
            uploader_user_id=uploader,
            storage_key=f"media/{uuid.uuid4()}.jpg",
            thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
            mime="image/jpeg",
            size_bytes=1000,
            status="ready",
            **fields,
        )
        session.add(m)
        return m

    stranger = media(chic.user_id)  # someone else's upload
    pending = media(user_id)
    pending.status = "pending_upload"
    mine = media(user_id)
    await session.commit()
    for bad in (stranger.id, pending.id, uuid.uuid4()):
        r = await api.post(url, json={"yes": True, "media_id": str(bad)}, headers=headers)
        assert r.status_code == 422 and code(r) == "media_invalid"
    r = await api.post(url, json={"yes": True, "media_id": str(mine.id)}, headers=headers)
    assert r.status_code == 200, r.text
    order = await session.get(Order, uuid.UUID(out["id"]))
    assert order.as_pictured_media_id == mine.id


async def test_as_pictured_is_for_marche_orders(api, session, signup, chic):
    headers, user_id = await buyer(session, signup)
    book = await unlock(session, user_id, chic)  # a received order typed in a store's order book
    r = await api.post(
        f"{API}/me/orders/{book.id}/as-pictured", json={"yes": True}, headers=headers
    )
    assert r.status_code == 400 and code(r) == "not_a_market_order"


async def test_received_moves_through_the_flow_and_opens_the_contact_window(
    api, session, signup, chic, robe
):
    session.add(Setting(key="order_contact_access_days", value=10))
    await session.commit()
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe))
    await advance(session, out["id"], "confirmed", actor=chic.user_id)
    # the buyer says it arrived before the store marked it: the order is delivered by their word
    r = await api.post(f"{API}/me/orders/{out['id']}/received", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "delivered" and r.json()["buyer_answer"] == "received"
    order = await session.get(Order, uuid.UUID(out["id"]))
    await session.refresh(order)
    assert order.delivered_at is not None and order.buyer_received_at is not None
    assert abs(order.access_until - (order.delivered_at + timedelta(days=10))) < timedelta(
        seconds=1
    )
    events = (
        await session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == order.id)
            .order_by(OrderEvent.created_at)
        )
    ).all()
    assert (
        events[-1].status == "delivered" and events[-1].note == "received, confirmed by the buyer"
    )


async def test_not_received_keeps_working_with_the_new_card(api, session, signup, chic, robe):
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe))
    await advance(session, out["id"], "confirmed", "shipped", actor=chic.user_id)
    r = await api.post(f"{API}/me/orders/{out['id']}/not-received", headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["order"]["buyer_answer"] == "not_received" and body["order"]["source"] == "market"
    assert body["claim_draft"]["order_id"] == out["id"]
    assert body["order"]["next_action"] is None


async def test_a_miss_can_be_contested_once(api, session, signup, chic, robe):
    headers, _ = await free_buyer(session, signup, chic)
    out = await put_order(api, headers, order_body(chic, robe))
    url = f"{API}/me/orders/{out['id']}/contest"
    # nothing to contest on an order that is not a miss
    r = await api.post(url, json={"reason": "le livreur n'a jamais appelé"}, headers=headers)
    assert r.status_code == 400 and code(r) == "invalid_transition"
    await advance(session, out["id"], "confirmed", "shipped", "returned", actor=chic.user_id)
    detail = await get_order(api, headers, out["id"])
    assert detail["can_contest"] is True and detail["status"] == "returned"
    # the usual guard: no phone number, no label word
    r = await api.post(url, json={"reason": "appelez-moi au 98 765 432"}, headers=headers)
    assert r.status_code == 422
    r = await api.post(url, json={"reason": "c'est une arnaque de la boutique"}, headers=headers)
    assert r.status_code == 422
    other, _ = await buyer(session, signup)
    assert (await api.post(url, json={"reason": "pas moi"}, headers=other)).status_code == 404
    r = await api.post(url, json={"reason": "  le livreur n'a jamais   appelé  "}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["can_contest"] is False
    note = await session.scalar(
        select(OrderEvent.note).where(
            OrderEvent.order_id == uuid.UUID(out["id"]), OrderEvent.note.like("contested%")
        )
    )
    assert note == "contested by the buyer: le livreur n'a jamais appelé"
    again = await api.post(url, json={"reason": "encore une fois"}, headers=headers)
    assert again.status_code == 409 and code(again) == "already_contested"
    told = list(
        await session.scalars(select(Notification).where(Notification.kind == "order.contested"))
    )
    assert len(told) == 1 and told[0].user_id == chic.user_id
    # the contest is a note on the same state: still one "returned" step
    steps = [s["status"] for s in (await get_order(api, headers, out["id"]))["steps"]]
    assert steps == ["pending_confirmation", "confirmed", "shipped", "returned"]
    # a parcel refused at the door can be contested as well
    refused = await put_order(api, headers, order_body(chic, robe))
    await advance(session, refused["id"], "confirmed", "shipped", "refused", actor=chic.user_id)
    r = await api.post(
        f"{API}/me/orders/{refused['id']}/contest",
        json={"reason": "refus non justifié"},
        headers=headers,
    )
    assert r.status_code == 200, r.text


async def test_a_contested_miss_is_left_out_of_the_next_order_rule(
    api, session, signup, chic, robe
):
    # two misses limit the account to one open order at a time
    headers, _ = await free_buyer(session, signup, chic)
    for _ in range(2):
        o = await put_order(api, headers, order_body(chic, robe))
        await advance(session, o["id"], "confirmed", "shipped", "returned", actor=chic.user_id)
    open_one = await api.post(
        f"{API}/me/orders/market", json=order_body(chic, robe), headers=headers
    )
    assert open_one.status_code == 201  # nothing is open: the limit lets one through
    blocked = await api.post(
        f"{API}/me/orders/market", json=order_body(chic, robe), headers=headers
    )
    assert blocked.status_code == 409 and blocked.json()["error"]["reason"] == "missed_deliveries"

    # the same two misses, one of them contested: only one counts, the account is not limited
    headers, _ = await free_buyer(session, signup, chic)
    first = await put_order(api, headers, order_body(chic, robe))
    second = await put_order(api, headers, order_body(chic, robe))
    for o in (first, second):
        await advance(session, o["id"], "confirmed", "shipped", "returned", actor=chic.user_id)
    r = await api.post(
        f"{API}/me/orders/{first['id']}/contest",
        json={"reason": "retour contesté"},
        headers=headers,
    )
    assert r.status_code == 200
    for _ in range(2):  # two open orders at once: no limit
        r = await api.post(f"{API}/me/orders/market", json=order_body(chic, robe), headers=headers)
        assert r.status_code == 201, r.text


async def test_the_product_photo_shows_on_the_card_the_lines_and_the_basket(
    api, session, signup, chic, robe
):
    await add_photo(session, robe, chic.user_id)
    headers, _ = await free_buyer(session, signup, chic)
    r = await api.put(
        f"{API}/me/basket/lines",
        json={
            "product_id": str(robe.id),
            "options": {"colour": "beige", "size_clothes": "m"},
            "quantity": 1,
        },
        headers=headers,
    )
    photo = r.json()["groups"][0]["lines"][0]["product"]["photo"]
    assert set(photo) == {"url", "thumb_url"} and photo["url"] and photo["thumb_url"]
    out = await put_order(api, headers, order_body(chic, robe))
    assert set(out["lines_summary"]["photo"]) == {"url", "thumb_url"}
    assert set(out["lines"][0]["photo"]) == {"url", "thumb_url"}
    card = (await listing(api, headers))[0]
    assert card["lines_summary"]["photo"]["url"]
