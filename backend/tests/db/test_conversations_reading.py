"""Conversations, reading (MSG-2, MSG-4): my list with its tabs, counts, search and paging, the
unread and "to answer" rules, the stream with the order's own events merged in by time, "seen",
and the menu badge. A store sees the conversations of its store and the ones where it is a buyer; a
question stays anonymous for the store, also in the search."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models.commerce import Order, OrderEvent
from app.models.messaging import Conversation, ConversationMessage
from app.models.users import User
from app.services.conversations.service import ConversationService
from tests.db.catalogue_factory import make_product
from tests.db.conversations_world import (
    API,
    make_talk,
    open_conversation,
    order_of,
    read_conversation,
    say,
)
from tests.db.market_world import buyer, open_store

pytestmark = pytest.mark.integration


@pytest.fixture
async def talk(session, signup, verified_stores):
    return await make_talk(session, signup, verified_stores)


def hours(h: float) -> datetime:
    """`h` hours ago."""
    return datetime.now(UTC) - timedelta(hours=h)


async def user(session, user_id) -> User:
    return await session.get_one(User, user_id)


async def listing(api, headers, **params) -> dict:
    r = await api.get(f"{API}/me/conversations", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def ids(page: dict) -> list[str]:
    return [row["id"] for row in page["items"]]


@pytest.fixture
async def world(session, signup, verified_stores, talk):
    """Amira's three conversations (two questions, one order) and Karim's question at Chic Store;
    the store of the Chic Store account also asks a question at Mode Sfax as a buyer. Every message
    is dated (`at`), so the order of the list is what the dates say."""
    mode = await open_store(session, signup, verified_stores, name="Mode Sfax")
    veste = await make_product(
        session, mode.profile.id, mode.user_id, name="Veste en jean", stock={("beige", "m"): 3}
    )
    kheireddine, karim_id = await buyer(session, signup)
    svc = ConversationService(session, None)
    amira, chic = await user(session, talk.user_id), await user(session, talk.shop.user_id)
    karim = await user(session, karim_id)
    order = await order_of(session, talk, "confirmed", "shipped")

    async def write(who, product_or_order, text, at, *, key="product_id"):
        conv, _ = await svc.open(who, **{key: product_or_order.id})
        await svc.send(who, conv.id, text, at=at)
        return conv

    q1 = await write(amira, talk.product, "Bonjour, la robe existe en XL ?", hours(6))
    await svc.send(chic, q1.id, "Oui, la taille XL est disponible.", at=hours(5))
    q2 = await write(amira, veste, "La veste est-elle en stock ?", hours(4))
    o1 = await write(amira, order, "Vous livrez après 17 h ?", hours(3), key="order_id")
    await svc.send(chic, o1.id, "Oui, c'est noté pour le livreur.", at=hours(2))
    q3 = await write(karim, talk.product, "Quelle est la longueur de la robe ?", hours(1))
    q4 = await write(chic, veste, "Cette veste existe en noir ?", hours(0.5))
    await svc.mark_read(amira, q1.id, at=hours(4.5))  # Amira read Chic's answer? no: after it
    await session.commit()
    return {
        "q1": q1, "q2": q2, "o1": o1, "q3": q3, "q4": q4, "order": order, "mode": mode,
        "karim": (kheireddine, karim_id),
    }  # fmt: skip


async def test_my_list_is_newest_activity_first_with_the_row_facts(api, talk, world):
    page = await listing(api, talk.headers)
    assert ids(page) == [str(world[k].id) for k in ("o1", "q2", "q1")]
    by_kind = {row["id"]: row for row in page["items"]}
    o1, q1, q2 = (by_kind[str(world[k].id)] for k in ("o1", "q1", "q2"))
    assert o1["kind"] == "order" and o1["side"] == "buyer"
    assert o1["other"]["name"] == "Chic Store" and o1["other"]["slug"] == "chic-store"
    order = o1["about"]["order"]
    assert order["reference"] == world["order"].reference and order["status"] == "shipped"
    assert order["status_name"]["fr"] and order["status_name"]["ar"] and order["status_name"]["en"]
    assert order["lines_summary"] == {"first_name": "Robe lin beige", "count": 1, "photo": None}
    assert o1["about"]["product"] is None
    assert (
        o1["last"]["text"] == "Oui, c'est noté pour le livreur." and o1["last"]["side"] == "store"
    )
    assert o1["last"]["photo"] is False
    assert q1["about"]["product"]["name"] == "Robe lin beige" and q1["about"]["order"] is None
    assert q2["other"]["name"] == "Mode Sfax" and q2["last"]["side"] == "buyer"
    assert (o1["closed"], o1["closes_at"], q1["to_answer"]) == (False, None, False)
    # unread = the other side's messages after my last read: the answer in q1 came before my read
    assert (o1["unread"], q1["unread"], q2["unread"]) == (1, 0, 0)


async def test_the_tabs_and_the_counts_cover_all_my_conversations(api, talk, world):
    page = await listing(api, talk.headers)
    assert page["counts"] == {"all": 3, "orders": 1, "questions": 2, "unread": 1, "todo": 0}
    assert ids(await listing(api, talk.headers, filter="orders")) == [str(world["o1"].id)]
    assert ids(await listing(api, talk.headers, filter="questions")) == [
        str(world["q2"].id),
        str(world["q1"].id),
    ]
    only_unread = await listing(api, talk.headers, filter="unread")
    assert ids(only_unread) == [str(world["o1"].id)]
    assert only_unread["counts"]["all"] == 3  # the counts ignore the tab
    assert (await listing(api, talk.headers, filter="todo"))["items"] == []
    r = await api.get(f"{API}/me/conversations", params={"filter": "bogus"}, headers=talk.headers)
    assert r.status_code == 422


async def test_a_store_sees_its_store_and_the_conversations_where_it_is_a_buyer(api, talk, world):
    page = await listing(api, talk.shop.headers)
    sides = {row["id"]: row["side"] for row in page["items"]}
    assert sides == {
        str(world["q4"].id): "buyer",  # it asked Mode Sfax as a buyer
        str(world["q3"].id): "store",
        str(world["o1"].id): "store",
        str(world["q1"].id): "store",
    }
    assert ids(page) == [str(world[k].id) for k in ("q4", "q3", "o1", "q1")]
    by_id = {row["id"]: row for row in page["items"]}
    # "à répondre": the store side, the buyer wrote last. As a buyer it has nothing to answer.
    assert [row["to_answer"] for row in page["items"]] == [False, True, False, False]
    assert page["counts"] == {"all": 4, "orders": 1, "questions": 3, "unread": 1, "todo": 1}
    assert ids(await listing(api, talk.shop.headers, filter="todo")) == [str(world["q3"].id)]
    # Karim's question is anonymous; Amira's order shows her nickname
    assert by_id[str(world["q3"].id)]["other"]["name"] is None
    assert by_id[str(world["o1"].id)]["other"]["kind"] == "buyer"
    assert by_id[str(world["o1"].id)]["other"]["name"]
    assert by_id[str(world["q4"].id)]["other"]["name"] == "Mode Sfax"
    assert by_id[str(world["q3"].id)]["unread"] == 1 and by_id[str(world["q1"].id)]["unread"] == 0


async def test_search_finds_a_product_an_order_a_store_or_a_buyer(api, session, talk, world):
    ref = world["order"].reference
    assert ids(await listing(api, talk.headers, q="veste")) == [str(world["q2"].id)]
    assert ids(await listing(api, talk.headers, q="ROBE")) == [
        str(world["o1"].id),
        str(world["q1"].id),
    ]
    assert ids(await listing(api, talk.headers, q=ref.lower())) == [str(world["o1"].id)]
    assert ids(await listing(api, talk.headers, q="mode sfax")) == [str(world["q2"].id)]
    assert ids(await listing(api, talk.headers, q="chic")) == [
        str(world["o1"].id),
        str(world["q1"].id),
    ]
    assert (await listing(api, talk.headers, q="rien du tout"))["items"] == []
    # a store finds a buyer by nickname on an order, never on a question
    amira = await user(session, talk.user_id)
    found = await listing(api, talk.shop.headers, q=amira.nickname)
    assert ids(found) == [str(world["o1"].id)]
    karim = await user(session, world["karim"][1])
    assert (await listing(api, talk.shop.headers, q=karim.nickname))["items"] == []
    # the search never escapes its pattern characters
    assert (await listing(api, talk.headers, q="%"))["items"] == []


async def test_the_list_pages_with_a_cursor_and_the_last_message_is_short(
    api, session, talk, world
):
    chic = await user(session, talk.shop.user_id)
    svc = ConversationService(session, None)
    await svc.send(chic, world["q1"].id, "Un très long message. " * 30, at=hours(0.1))
    await session.commit()
    first = await listing(api, talk.shop.headers, limit=3)
    assert len(first["items"]) == 3 and first["next_cursor"]
    assert first["items"][0]["id"] == str(world["q1"].id)  # new activity moves it up
    last = first["items"][0]["last"]["text"]
    assert len(last) <= 120 and last.endswith("…") and last.startswith("Un très long message.")
    second = await listing(api, talk.shop.headers, limit=3, cursor=first["next_cursor"])
    assert len(second["items"]) == 1 and second["next_cursor"] is None
    assert set(ids(first)) | set(ids(second)) == {
        str(world[k].id) for k in ("q4", "q3", "o1", "q1")
    }
    bad = await api.get(
        f"{API}/me/conversations", params={"cursor": "nope"}, headers=talk.shop.headers
    )
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "invalid_cursor"


async def test_an_empty_conversation_is_listed_by_the_day_it_was_opened(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    page = await listing(api, talk.headers)
    [row] = page["items"]
    assert row["id"] == c["id"] and row["last"] is None and row["unread"] == 0
    assert row["to_answer"] is False
    store = await listing(api, talk.shop.headers)
    assert store["items"][0]["to_answer"] is False  # nobody wrote: nothing to answer


# ---------- unread, seen, the badge ----------


async def test_unread_seen_and_the_menu_badge(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    cid = c["id"]
    badge = lambda headers: api.get(f"{API}/me/counters", headers=headers)  # noqa: E731
    assert (await badge(talk.shop.headers)).json()["messages_unread"] == 0
    await say(api, talk.headers, cid, "Bonjour")
    await say(api, talk.headers, cid, "Vous êtes là ?")
    assert (await badge(talk.shop.headers)).json()[
        "messages_unread"
    ] == 1  # conversations, not messages
    assert (await badge(talk.headers)).json()["messages_unread"] == 0  # my own messages
    row = (await listing(api, talk.shop.headers))["items"][0]
    assert row["unread"] == 2 and row["to_answer"] is True
    # my messages are not "seen" until the other side reads
    stream = await read_conversation(api, talk.headers, cid)
    assert [i["seen"] for i in stream["items"]] == [False, False]
    # opening does not mark it read
    await read_conversation(api, talk.shop.headers, cid)
    assert (await badge(talk.shop.headers)).json()["messages_unread"] == 1
    r = await api.post(f"{API}/me/conversations/{cid}/read", headers=talk.shop.headers)
    assert r.status_code == 204
    assert (await badge(talk.shop.headers)).json()["messages_unread"] == 0
    row = (await listing(api, talk.shop.headers))["items"][0]
    assert row["unread"] == 0 and row["to_answer"] is True  # read, but still to answer
    stream = await read_conversation(api, talk.headers, cid)
    assert [i["seen"] for i in stream["items"]] == [True, True]
    # the store answers: the buyer has one unread conversation, the store none, nothing to answer
    await say(api, talk.shop.headers, cid, "Oui, bonjour")
    assert (await badge(talk.headers)).json()["messages_unread"] == 1
    assert (await badge(talk.shop.headers)).json()["messages_unread"] == 0
    stream = await read_conversation(api, talk.shop.headers, cid)
    assert [(i["mine"], i["seen"]) for i in stream["items"]] == [
        (False, False),
        (False, False),
        (True, False),
    ]
    assert (await listing(api, talk.shop.headers))["items"][0]["to_answer"] is False
    # marking a conversation read is idempotent
    for _ in range(2):
        assert (
            await api.post(f"{API}/me/conversations/{cid}/read", headers=talk.headers)
        ).status_code == 204
    assert (await badge(talk.headers)).json()["messages_unread"] == 0


async def test_a_removed_message_counts_for_nothing_and_shows_no_text(api, session, talk):
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    cid = c["id"]
    await say(api, talk.headers, cid, "Bonjour")
    sent = (await say(api, talk.shop.headers, cid, "Une réponse retirée")).json()
    message = await session.get(ConversationMessage, uuid.UUID(sent["id"]))
    message.removed_at = datetime.now(UTC)
    await session.commit()
    stream = await read_conversation(api, talk.headers, cid)
    removed = stream["items"][1]
    assert removed["removed"] is True and removed["body"] is None and removed["photo"] is None
    row = (await listing(api, talk.headers))["items"][0]
    assert row["unread"] == 0 and row["last"]["text"] == "Bonjour"  # the removed one is skipped
    assert (await api.get(f"{API}/me/counters", headers=talk.headers)).json()[
        "messages_unread"
    ] == 0


# ---------- the stream with the order's events ----------


async def test_the_orders_events_are_merged_into_the_stream_by_time(api, session, talk):
    order = await order_of(session, talk)  # placed
    placed = await session.scalar(
        select(OrderEvent.created_at).where(OrderEvent.order_id == order.id)
    )
    minute = timedelta(minutes=1)

    async def event(status: str, at: datetime) -> None:
        session.add(OrderEvent(order_id=order.id, status=status, created_at=at))
        await session.commit()

    # the dates are written, so the order of the stream is what they say (no clock involved)
    svc = ConversationService(session, None)
    amira, chic = await user(session, talk.user_id), await user(session, talk.shop.user_id)
    conv, _ = await svc.open(amira, order_id=order.id)
    await svc.send(amira, conv.id, "Vous pouvez livrer après 17 h ?", at=placed + minute)
    await event("confirmed", placed + 2 * minute)
    await svc.send(chic, conv.id, "C'est noté pour le livreur.", at=placed + 3 * minute)
    await event("shipped", placed + 4 * minute)
    await svc.send(amira, conv.id, "Merci !", at=placed + 5 * minute)
    await session.commit()
    cid = str(conv.id)

    stream = await read_conversation(api, talk.headers, cid)
    shape = [i["body"] if i["type"] == "message" else i["status"] for i in stream["items"]]
    assert shape == [
        "pending_confirmation",
        "Vous pouvez livrer après 17 h ?",
        "confirmed",
        "C'est noté pour le livreur.",
        "shipped",
        "Merci !",
    ]
    event_item = stream["items"][2]
    assert set(event_item) == {"type", "status", "status_name", "at"}
    assert event_item["status_name"]["fr"] and event_item["status_name"]["en"]
    # both sides read the same stream
    mine = await read_conversation(api, talk.shop.headers, cid)
    assert [i["type"] for i in mine["items"]] == [i["type"] for i in stream["items"]]
    assert [i.get("mine") for i in mine["items"] if i["type"] == "message"] == [False, True, False]

    # pages of two, oldest first inside a page, the cursor goes back in time
    pages, before = [], None
    while True:
        params = {"limit": 2, **({"before": before} if before else {})}
        page = await read_conversation(api, talk.headers, cid, **params)
        pages.append(page["items"])
        before = page["next_before"]
        if before is None:
            break
    assert [len(p) for p in pages] == [2, 2, 2]
    flat = [i for p in reversed(pages) for i in p]
    assert [i.get("body") or i["status"] for i in flat] == shape
    # a note on the order (a state that repeats) is not a step
    await event("shipped", placed + 6 * minute)
    again = await read_conversation(api, talk.headers, cid)
    assert [i["type"] for i in again["items"]].count("event") == 3


async def test_the_order_slip_holds_the_lines_the_steps_and_never_the_buyers_contact(
    api, session, talk
):
    order = await order_of(session, talk, "confirmed")
    c = await open_conversation(api, talk.headers, order_id=str(order.id))
    slip = c["order"]
    assert slip["reference"] == order.reference and slip["status"] == "confirmed"
    assert slip["lines"] == [
        {
            "name": "Robe lin beige",
            "options": {"colour": "beige", "size_clothes": "m"},
            "quantity": 1,
            "unit_price": "89.000",
        }
    ]
    assert (slip["subtotal"], slip["fee"], slip["total"]) == ("89.000", "7.000", "96.000")
    assert [s["status"] for s in slip["steps"]] == ["pending_confirmation", "confirmed"]
    assert slip["delivery"] == {"mode": "carrier", "governorate": "ariana", "city": "Ariana"}
    assert slip["expected_on"] is not None and slip["status_name"]["fr"]
    # the buyer's phone and address stay on the order
    text = str(c) + str(await read_conversation(api, talk.shop.headers, c["id"]))
    for secret in ("Jasmins", "Amira Test", "+2165", "Sonner"):
        assert secret not in text, secret
    assert c["product"] is None and c["about"]["product"] is None
    assert c["about"]["order"]["reference"] == order.reference


async def test_a_conversation_keeps_its_two_sides_even_if_the_order_changes_hands(
    api, session, talk
):
    order = await order_of(session, talk)
    c = await open_conversation(api, talk.headers, order_id=str(order.id))
    row = await session.get(Conversation, uuid.UUID(c["id"]))
    assert row.buyer_user_id == talk.user_id and row.store_user_id == talk.shop.user_id
    assert row.order_id == order.id and row.product_id is None and row.kind_code == "order"
    assert (await session.scalar(select(Order.id).where(Order.id == order.id))) == order.id


# ---------- the product in the context column ----------


async def test_the_product_card_is_live_price_photo_stock_and_whether_the_marche_shows_it(
    api, session, talk
):
    from decimal import Decimal

    from sqlalchemy import update

    from app.models.catalogue import Product, ProductVariant
    from tests.db.market_world import add_photo

    await add_photo(session, talk.product, talk.shop.user_id)
    c = await open_conversation(api, talk.headers, product_id=str(talk.product.id))
    card = c["about"]["product"]
    assert card["price"] == "89.000" and card["photo"]["url"].startswith("http")
    assert card["photo"]["thumb_url"].startswith("http")
    # a running promotion is the price now
    await session.execute(
        update(Product)
        .where(Product.id == talk.product.id)
        .values(promo_price=Decimal("69.000"), promo_ends_at=datetime.now(UTC) + timedelta(days=2))
    )
    await session.commit()
    stream = await read_conversation(api, talk.shop.headers, c["id"])
    assert stream["conversation"]["about"]["product"]["price"] == "69.000"
    assert stream["conversation"]["product"]["price"] == "69.000"
    assert stream["conversation"]["product"]["in_stock"] is True
    # sold out, then paused: the conversation stays, the card says what is true now
    await session.execute(update(ProductVariant).values(stock=0))
    await session.execute(
        update(Product).where(Product.id == talk.product.id).values(status="paused")
    )
    await session.commit()
    product = (await read_conversation(api, talk.headers, c["id"]))["conversation"]["product"]
    assert product["in_stock"] is False and product["published"] is False
    await say(api, talk.headers, c["id"], "Elle reviendra en stock ?")  # still writable


async def test_a_first_message_can_be_a_photo_alone(api, session, talk):
    from tests.db.conversations_world import message_photo

    media = await message_photo(session, talk.user_id)
    c = await open_conversation(
        api, talk.headers, product_id=str(talk.product.id), media_id=str(media.id)
    )
    [item] = (await read_conversation(api, talk.headers, c["id"]))["items"]
    assert item["body"] is None and item["photo"]["url"].startswith("http")
    row = (await listing(api, talk.headers))["items"][0]
    assert row["last"]["text"] is None and row["last"]["photo"] is True


async def test_two_opens_at_once_end_with_one_conversation(session, talk):
    """A double submit that races the unique index gets the conversation that won."""
    from app.models.catalogue import Product

    svc = ConversationService(session, None)
    amira = await user(session, talk.user_id)
    first, created = await svc.open(amira, product_id=talk.product.id)
    assert created is True
    product = await session.get(Product, talk.product.id)
    rival = Conversation(
        kind_code="question",
        buyer_user_id=amira.id,
        store_profile_id=product.profile_id,
        store_user_id=talk.shop.user_id,
        product_id=product.id,
    )
    lookup = select(Conversation).where(
        Conversation.buyer_user_id == amira.id, Conversation.product_id == product.id
    )
    won, created = await svc._create(rival, lookup)
    assert created is False and won.id == first.id
    assert len((await session.scalars(select(Conversation))).all()) == 1
