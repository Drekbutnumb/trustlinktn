"""A store's automatic rules (ACC-8, section 9a): `GET` / `PUT /me/store/rules`, and what each rule
does: `auto_confirm_in_stock` (a placed order is confirmed at once), `message_on_ship` (a message in
the order's conversation when it is shipped), `photo_before_ship` (the packing list asks for a
photo), `call_before` (a task, tested with the queue).

Hard rules under test: every change is logged (history over overwrite); an automatic confirmation is
the same move as a click (the buyer is told, the stock stays taken) and is marked `auto`; a message
goes through the same guards as any message (a tracking number that looks like a phone number is
masked, so it is left out); a rule that cannot act never stops the order."""

import pytest
from sqlalchemy import select

from app.core.crypto import get_crypto
from app.models.commerce import Order, OrderEvent
from app.models.images import Notification
from app.models.messaging import Conversation, ConversationMessage
from app.models.stores import StoreDetailChange, StoreDetails
from app.services.identity.service import IdentityService
from tests.db.market_world import buyer, relax_limits
from tests.db.orders_world import order_body, put_order
from tests.db.store_today_world import API, code, make_today, order_at, put_rules

pytestmark = pytest.mark.integration

RULES = f"{API}/me/store/rules"
ORDERS = f"{API}/me/store/orders"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def w(session, signup, verified_stores):
    return await make_today(session, signup, verified_stores)


async def get_rules(api, w):
    r = await api.get(RULES, headers=w.shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


async def changes(session, w, *fields) -> list[StoreDetailChange]:
    stmt = select(StoreDetailChange).where(StoreDetailChange.profile_id == w.shop.profile.id)
    if fields:
        stmt = stmt.where(StoreDetailChange.field.in_(fields))
    return list(await session.scalars(stmt.order_by(StoreDetailChange.created_at)))


# ---------- reading and saving ----------


async def test_only_the_verified_store_owner_reads_or_saves_the_rules(api, session, signup):
    assert (await api.get(RULES)).status_code == 401
    headers, _ = await buyer(session, signup)
    r = await api.get(RULES, headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")
    r = await api.put(RULES, json={"message_on_ship": True}, headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")


async def test_a_store_that_saved_nothing_has_every_rule_off_and_the_summary_on(api, w):
    assert await get_rules(api, w) == {
        "auto_confirm_in_stock": False,
        "message_on_ship": False,
        "call_before": [],
        "photo_before_ship": False,
        "weekly_summary": True,
        "preparation_default": "h24",
        "night_reply": False,
    }


async def test_the_rules_are_saved_and_read_back(api, session, w):
    r = await put_rules(
        api,
        w,
        auto_confirm_in_stock=True,
        message_on_ship=True,
        call_before=["gabes", "sfax"],
        photo_before_ship=True,
        weekly_summary=False,
    )
    assert r.status_code == 200, r.text
    got = r.json()
    assert got == await get_rules(api, w)
    assert got["auto_confirm_in_stock"] and got["message_on_ship"] and got["photo_before_ship"]
    assert got["weekly_summary"] is False
    assert [g["code"] for g in got["call_before"]] == ["gabes", "sfax"]
    assert got["call_before"][0]["name"] == {"fr": "Gabès", "ar": "قابس", "en": "Gabes"}
    # stored as data: a missing key = off
    details = await session.get(StoreDetails, w.shop.profile.id, populate_existing=True)
    assert details.rules == {
        "auto_confirm_in_stock": True,
        "message_on_ship": True,
        "call_before": ["gabes", "sfax"],
        "photo_before_ship": True,
    }
    assert details.weekly_summary is False


async def test_a_rule_left_out_stays_as_it_is(api, w):
    await put_rules(api, w, auto_confirm_in_stock=True, call_before=["gabes"])
    got = (await put_rules(api, w, message_on_ship=True)).json()
    assert got["auto_confirm_in_stock"] and got["message_on_ship"]
    assert [g["code"] for g in got["call_before"]] == ["gabes"]
    # an empty list clears the governorates
    got = (await put_rules(api, w, call_before=[])).json()
    assert got["call_before"] == [] and got["auto_confirm_in_stock"]


async def test_governorates_are_checked_trimmed_and_listed_once(api, session, w):
    r = await put_rules(api, w, call_before=["Gabes ", "gabes", "sfax"])
    assert [g["code"] for g in r.json()["call_before"]] == ["gabes", "sfax"]
    r = await put_rules(api, w, call_before=["gabes", "atlantis"], message_on_ship=True)
    assert (r.status_code, code(r)) == (422, "invalid_governorate")
    assert r.json()["error"]["unknown"] == ["atlantis"]
    # nothing of the refused request was saved
    got = await get_rules(api, w)
    assert got["message_on_ship"] is False
    assert [g["code"] for g in got["call_before"]] == ["gabes", "sfax"]


async def test_every_change_is_logged_with_what_it_was(api, session, w):
    await put_rules(api, w, auto_confirm_in_stock=True, call_before=["gabes"], weekly_summary=False)
    await put_rules(api, w, auto_confirm_in_stock=True)  # no change: nothing logged
    await put_rules(api, w, auto_confirm_in_stock=False, call_before=["gabes", "sfax"])

    rows = await changes(session, w)
    log = [(c.field, c.old_value, c.new_value, c.changed_by) for c in rows]
    assert log == [
        ("rules.auto_confirm_in_stock", False, True, w.shop.user_id),
        ("rules.call_before", [], ["gabes"], w.shop.user_id),
        ("weekly_summary", True, False, w.shop.user_id),
        ("rules.auto_confirm_in_stock", True, False, w.shop.user_id),
        ("rules.call_before", ["gabes"], ["gabes", "sfax"], w.shop.user_id),
    ]


# ---------- auto_confirm_in_stock ----------


async def place(api, session, signup, w, **delivery):
    headers, user_id = await buyer(session, signup)
    out = await put_order(api, headers, order_body(w.shop, w.product, **delivery))
    return headers, user_id, out


async def test_with_the_rule_off_a_placed_order_waits_for_the_store(api, session, signup, w):
    _, _, out = await place(api, session, signup, w)
    assert out["status"] == "pending_confirmation"


async def test_with_the_rule_on_a_placed_order_is_confirmed_at_once_as_if_the_store_clicked(
    api, session, signup, w
):
    await put_rules(api, w, auto_confirm_in_stock=True)
    _, buyer_id, out = await place(api, session, signup, w)

    assert out["status"] == "confirmed"
    order = await session.get(Order, out["id"], populate_existing=True)
    assert order.status == "confirmed" and order.confirmed_at is not None
    events = list(
        await session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == order.id)
            .order_by(OrderEvent.created_at, OrderEvent.id)
        )
    )
    assert [e.status for e in events] == ["pending_confirmation", "confirmed"]
    assert events[1].note.startswith("auto:") and events[1].actor_user_id == w.shop.user_id
    # the buyer is told as for a confirmation
    [told] = list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == buyer_id, Notification.kind == "order.confirmed"
            )
        )
    )
    assert told.payload == {"order_id": str(order.id), "auto": True}
    # the store was told of the new order, and the stock stays taken
    placed = list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == w.shop.user_id, Notification.kind == "order.placed"
            )
        )
    )
    assert len(placed) == 1
    # the store's own view marks the step `auto`
    r = await api.get(f"{ORDERS}/{order.id}", headers=w.shop.headers)
    steps = r.json()["steps"]
    assert [(s["status"], s["auto"]) for s in steps] == [
        ("pending_confirmation", False),
        ("confirmed", True),
    ]
    # it is now an order to ship, not one to confirm
    assert r.json()["next_action"] == "ship"


async def test_the_rule_turned_off_again_stops_confirming(api, session, signup, w):
    await put_rules(api, w, auto_confirm_in_stock=True)
    await put_rules(api, w, auto_confirm_in_stock=False)
    _, _, out = await place(api, session, signup, w)
    assert out["status"] == "pending_confirmation"


async def test_a_pickup_order_is_confirmed_too(api, session, signup, w):
    from app.models.stores import StoreDelivery

    delivery = await session.get(StoreDelivery, w.shop.profile.id)
    delivery.mode_codes = ["carrier", "pickup"]
    await session.commit()
    await put_rules(api, w, auto_confirm_in_stock=True)
    _, _, out = await place(api, session, signup, w, mode="pickup")
    assert out["status"] == "confirmed"


# ---------- message_on_ship ----------


async def conversation_of(session, order) -> tuple[Conversation | None, list[ConversationMessage]]:
    conv = await session.scalar(select(Conversation).where(Conversation.order_id == order.id))
    if conv is None:
        return None, []
    rows = await session.scalars(
        select(ConversationMessage)
        .where(ConversationMessage.conversation_id == conv.id)
        .order_by(ConversationMessage.created_at, ConversationMessage.id)
    )
    return conv, list(rows)


async def ship(api, w, order, **body):
    r = await api.post(f"{ORDERS}/{order.id}/ship", json=body, headers=w.shop.headers)
    assert r.status_code == 200, r.text
    return r


async def test_shipping_with_the_rule_on_writes_the_parcel_left_message_with_the_tracking(
    api, session, w
):
    await put_rules(api, w, message_on_ship=True)
    order = await order_at(session, w, steps=("confirmed",))

    await ship(api, w, order, tracking_number="CE123456789", carrier_code="intigo")

    conv, messages = await conversation_of(session, order)
    assert conv is not None and conv.kind_code == "order" and conv.buyer_user_id == w.buyer_id
    [message] = messages
    assert message.side == "store" and message.author_user_id == w.shop.user_id
    assert message.body == "Votre colis est parti. Numéro de suivi : CE123456789."
    assert message.masked is False and message.pay_first is False
    # the buyer is told of a new message, once
    told = list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == w.buyer_id, Notification.kind == "message.new"
            )
        )
    )
    assert [n.payload["conversation_id"] for n in told] == [str(conv.id)]
    # the buyer reads it in her conversation
    r = await api.get(f"{API}/me/conversations/{conv.id}", headers=w.buyer_headers)
    assert r.status_code == 200, r.text
    bodies = [i["body"] for i in r.json()["items"] if i["type"] == "message"]
    assert bodies == ["Votre colis est parti. Numéro de suivi : CE123456789."]


async def test_without_a_tracking_number_the_message_is_just_the_news(api, session, w):
    await put_rules(api, w, message_on_ship=True)
    order = await order_at(session, w, steps=("confirmed",))
    await ship(api, w, order)
    _, [message] = await conversation_of(session, order)
    assert message.body == "Votre colis est parti."


async def test_a_tracking_number_that_looks_like_a_phone_number_is_left_out(api, session, w):
    await put_rules(api, w, message_on_ship=True)
    order = await order_at(session, w, steps=("confirmed",))
    await ship(api, w, order, tracking_number="22123456")
    _, [message] = await conversation_of(session, order)
    assert message.body == "Votre colis est parti." and message.masked is False
    # the order itself keeps the number the store typed
    assert (
        await session.get(Order, order.id, populate_existing=True)
    ).tracking_number == "22123456"


async def test_with_the_rule_off_no_conversation_is_opened(api, session, w):
    order = await order_at(session, w, steps=("confirmed",))
    await ship(api, w, order, tracking_number="CE123456789")
    assert await conversation_of(session, order) == (None, [])


async def test_the_message_goes_in_the_conversation_that_already_exists(api, session, w):
    await put_rules(api, w, message_on_ship=True)
    order = await order_at(session, w, steps=("confirmed",))
    r = await api.post(
        f"{API}/me/conversations",
        json={"order_id": str(order.id), "body": "Bonjour, je prépare votre colis."},
        headers=w.shop.headers,
    )
    assert r.status_code in (200, 201), r.text
    await ship(api, w, order)
    _, messages = await conversation_of(session, order)
    assert [m.body for m in messages] == [
        "Bonjour, je prépare votre colis.",
        "Votre colis est parti.",
    ]
    assert len(list(await session.scalars(select(Conversation)))) == 1


async def test_an_order_whose_buyer_has_no_account_ships_without_a_message(api, session, w):
    await put_rules(api, w, message_on_ship=True)
    ident, _ = await IdentityService(session, get_crypto()).add("phone", "+21620123456")
    book = Order(
        reference="ORD-BOOK01",
        store_profile_id=w.shop.profile.id,
        seller_user_id=w.shop.user_id,
        buyer_identifier_id=ident.id,
        buyer_confirmed_at=None,
        items=[{"name": "Robe lin beige", "qty": 1, "unit_price": "89.000"}],
        total=89,
        confirm_token="tok-book-01",
        source="book",
        status="confirmed",
    )
    session.add(book)
    await session.commit()
    r = await ship(api, w, book, tracking_number="CE123456789")
    assert r.json()["status"] == "shipped"
    assert await conversation_of(session, book) == (None, [])


# ---------- photo_before_ship ----------


async def test_the_packing_list_asks_for_a_photo_when_the_rule_is_on(api, session, w):
    await order_at(session, w, steps=("confirmed",))
    r = await api.get(f"{ORDERS}/packing", headers=w.shop.headers)
    body = r.json()
    assert body["photo_asked"] is False
    assert [i["photo_asked"] for i in body["items"]] == [False]

    await put_rules(api, w, photo_before_ship=True)
    body = (await api.get(f"{ORDERS}/packing", headers=w.shop.headers)).json()
    assert body["photo_asked"] is True
    assert [i["photo_asked"] for i in body["items"]] == [True]
    assert body["orders_count"] == 1 and body["units"] == 1
