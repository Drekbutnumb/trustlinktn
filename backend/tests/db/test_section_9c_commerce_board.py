"""Section 9c, A7: the Commandes board (five columns: to confirm, to prepare, with the carrier,
waiting for the buyer, done) and where an order of the order book was taken (the channel).
Hard rules that bite: no buyer record on the board, a Marché buyer's phone never (the last 3 digits
of a number the store itself typed, order book only), the other facts as the row says them."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.tz import TUNIS
from app.models.claims import Evidence
from app.models.commerce import Order, OrderContactView
from app.models.system import Setting
from tests.db.market_world import API, buyer, code, open_store
from tests.db.store_order_world import STORE, World, make_world, place

pytestmark = pytest.mark.integration

BOARD = f"{STORE}/board"
KEYS = ["to_confirm", "to_prepare", "with_carrier", "awaiting_buyer", "done"]
DELIVERED = ("confirmed", "shipped", "delivered")


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores)


async def board(api, w: World, **params) -> dict:
    r = await api.get(BOARD, params=params, headers=w.shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


def column(out: dict, key: str) -> dict:
    return next(c for c in out["columns"] if c["key"] == key)


def refs(out: dict, key: str) -> list[str]:
    return [i["reference"] for i in column(out, key)["items"]]


async def received(session, order: Order, ago: timedelta, **fields) -> Order:
    """The buyer said "reçu" `ago` ago."""
    await session.execute(
        update(Order)
        .where(Order.id == order.id)
        .values(buyer_received_at=datetime.now(UTC) - ago, **fields)
    )
    await session.commit()
    await session.refresh(order)
    return order


async def book_order(api, w: World, **extra) -> dict:
    body = {
        "buyer_phone": "22 111 111",
        "items": [{"name": "Nike Air Max", "size": "42", "qty": 1, "unit_price": "189.500"}],
        "city": "Sfax",
        **extra,
    }
    r = await api.post(f"{API}/orders", json=body, headers=w.shop.headers)
    assert r.status_code == 201, r.text
    return r.json()


# ---------- the channel of an order of the order book ----------


async def test_the_reference_lists_the_order_channels(api):
    r = await api.get(f"{API}/reference")
    assert r.status_code == 200
    channels = r.json()["order_channels"]
    assert [c["code"] for c in channels] == [
        "facebook",
        "instagram",
        "tiktok",
        "phone",
        "whatsapp",
        "shop",
        "other",
    ]
    assert channels[3]["name"] == {"fr": "Téléphone", "ar": "الهاتف", "en": "Phone"}


async def test_an_order_of_the_book_says_where_it_was_taken(api, session, world):
    w = world
    out = await book_order(api, w, channel_code="Instagram")  # any case, one code
    assert out["order"]["channel_code"] == "instagram"
    stored = await session.scalar(
        select(Order.channel_code).where(Order.reference == out["order"]["reference"])
    )
    assert stored == "instagram"
    # it is optional
    assert (await book_order(api, w))["order"]["channel_code"] is None
    # an unknown channel is refused, and nothing is recorded
    before = len((await session.scalars(select(Order.id))).all())
    r = await api.post(
        f"{API}/orders",
        json={
            "buyer_phone": "22 111 112",
            "items": [{"name": "Sac", "qty": 1, "unit_price": "50"}],
            "channel_code": "telegram",
        },
        headers=w.shop.headers,
    )
    assert r.status_code == 422 and code(r) == "unknown_channel"
    assert len((await session.scalars(select(Order.id))).all()) == before


# ---------- the board ----------


async def test_the_board_sorts_the_orders_in_five_columns(api, session, world):
    w = world
    pending_old = await place(session, w, created_ago=timedelta(hours=3))
    pending_new = await place(session, w, created_ago=timedelta(hours=1))
    book = await book_order(api, w, channel_code="facebook")
    confirmed = await place(session, w, steps=("confirmed",), governorate="sfax")
    shipped = await place(session, w, steps=("confirmed", "shipped"))
    waiting = await place(session, w, steps=DELIVERED)
    answered_a = await place(session, w, steps=DELIVERED)
    answered_b = await place(session, w, steps=DELIVERED)
    declined = await place(session, w, steps=("declined",))
    too_old = await place(session, w, steps=("declined",), step_ago=timedelta(days=40))
    await received(session, answered_a, timedelta(days=2))
    now = datetime.now(UTC)
    await received(
        session,
        answered_b,
        timedelta(days=1),
        as_pictured=True,
        store_went_well=True,
        store_answered_at=now,
        outcome_shown_at=now,
    )

    out = await board(api, w)
    assert [c["key"] for c in out["columns"]] == KEYS
    assert [column(out, k)["count"] for k in KEYS] == [3, 1, 1, 1, 3]
    # what waits longest is on top; the book order came last
    assert refs(out, "to_confirm") == [
        pending_old.reference,
        pending_new.reference,
        book["order"]["reference"],
    ]
    assert refs(out, "to_prepare") == [confirmed.reference]
    assert refs(out, "with_carrier") == [shipped.reference]
    assert refs(out, "awaiting_buyer") == [waiting.reference]
    # finished: the newest first, the order that ended 40 days ago is not counted
    assert refs(out, "done") == [declined.reference, answered_b.reference, answered_a.reference]
    assert too_old.reference not in str(out)
    assert out["sources"] == {"all": 9, "market": 8, "book": 1}

    # a card is the order's row plus what the card shows
    row = column(out, "to_prepare")["items"][0]
    assert row["governorate"]["code"] == "sfax" and row["governorate"]["name"]["fr"]
    assert row["city"] == "Ariana" and row["channel"] is None and row["parcel_photo"] is False
    assert row["buyer_phone_tail"] is None and row["went_well"] is None
    assert row["status"] == "confirmed" and row["actions"] and row["total"]
    assert row["last_message"] is None and row["unread"] == 0
    book_row = column(out, "to_confirm")["items"][2]
    assert book_row["source"] == "book" and book_row["channel"]["code"] == "facebook"
    assert book_row["channel"]["name"]["fr"] == "Facebook" and book_row["governorate"] is None
    assert book_row["city"] == "Sfax" and book_row["buyer_phone_tail"] == "111"
    assert book_row["buyer"] is None  # the buyer has no account

    # how it went: the buyer's answer only once both show; the day it is said on its own
    done = {i["reference"]: i for i in column(out, "done")["items"]}
    auto = (answered_a.buyer_received_at + timedelta(days=7)).astimezone(TUNIS).date()
    assert done[answered_a.reference]["went_well"] == {
        "buyer": None,
        "store": None,
        "auto_on": auto.isoformat(),
    }
    assert done[answered_b.reference]["went_well"] == {
        "buyer": True,
        "store": True,
        "auto_on": None,
    }
    assert done[declined.reference]["went_well"] is None  # nothing to answer: it never arrived


async def test_a_buyer_answer_stays_hidden_from_the_store_until_both_show(api, session, world):
    w = world
    order = await place(session, w, steps=DELIVERED)
    await received(
        session,
        order,
        timedelta(days=1),
        as_pictured=False,  # the buyer said "no": the store does not see it yet
        store_went_well=True,
    )
    out = await board(api, w)
    item = column(out, "done")["items"][0]
    assert item["went_well"]["buyer"] is None and item["went_well"]["store"] is True
    assert item["went_well"]["auto_on"] is not None
    await session.execute(
        update(Order).where(Order.id == order.id).values(outcome_shown_at=datetime.now(UTC))
    )
    await session.commit()
    item = column(await board(api, w), "done")["items"][0]
    assert item["went_well"] == {"buyer": False, "store": True, "auto_on": None}


async def test_the_board_holds_no_buyer_record_and_no_marche_phone(api, session, world):
    w = world
    await place(session, w, steps=("confirmed",))
    await place(session, w, steps=DELIVERED)
    await book_order(api, w)
    out = await board(api, w)
    text = str(out)
    for forbidden in ("buyer_record", "phone", "address", "recipient"):
        assert forbidden not in text.replace("buyer_phone_tail", ""), forbidden
    assert (await session.scalars(select(OrderContactView))).all() == []  # nothing was read
    market_rows = [i for c in out["columns"] for i in c["items"] if i["source"] == "market"]
    assert market_rows and all(r["buyer_phone_tail"] is None for r in market_rows)
    # the buyer's nickname is the only name on a Marché card
    assert market_rows[0]["buyer"]["nickname"]


async def test_the_tail_of_a_book_number_shows_on_the_order_and_the_list_too(api, session, world):
    """The order page and the list name an order-book buyer like the board ("client · …111"):
    the last 3 digits of the number the store typed; a Marché order never has them."""
    w = world
    market = await place(session, w, steps=("confirmed",))
    book = await book_order(api, w)
    one = await api.get(f"{STORE}/{book['order']['id']}", headers=w.shop.headers)
    assert one.status_code == 200, one.text
    assert one.json()["buyer_phone_tail"] == "111" and one.json()["buyer"] is None
    other = (await api.get(f"{STORE}/{market.id}", headers=w.shop.headers)).json()
    assert other["buyer_phone_tail"] is None and other["buyer"]["nickname"]
    rows = (await api.get(STORE, headers=w.shop.headers)).json()["items"]
    tails = {r["source"]: r["buyer_phone_tail"] for r in rows}
    assert tails == {"book": "111", "market": None}
    # the tail is the number the store typed: the buyer's phone was never displayed (only the
    # record of the Marché order's buyer was read, logged, when its page opened)
    views = (await session.scalars(select(OrderContactView))).all()
    assert [v.field for v in views] == ["record"]


async def test_the_parcel_photo_shows_as_a_flag_on_the_card(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    assert column(await board(api, w), "to_prepare")["items"][0]["parcel_photo"] is False
    evidence = Evidence(
        uploader_user_id=w.shop.user_id,
        kind_code="item_photo",
        storage_key=f"raw/{uuid.uuid4()}",
        mime="image/jpeg",
        size_bytes=10,
        status="uploaded",
        uploaded_at=datetime.now(UTC),
    )
    session.add(evidence)
    await session.flush()
    await session.execute(
        update(Order).where(Order.id == order.id).values(parcel_photo_evidence_id=evidence.id)
    )
    await session.commit()
    assert column(await board(api, w), "to_prepare")["items"][0]["parcel_photo"] is True


async def test_the_filters_and_the_facets(api, session, world):
    w = world
    await place(session, w, created_ago=timedelta(hours=2))  # ariana
    await place(session, w, steps=("confirmed",), governorate="sfax")
    await place(session, w, steps=("confirmed", "shipped"), governorate="sfax")
    await place(session, w, steps=("confirmed", "shipped"), governorate="tunis")
    await place(session, w, steps=("declined",))  # finished: not in the governorates
    await book_order(api, w)

    out = await board(api, w)
    # the open orders' governorates, the most orders first (then by code)
    assert [(g["code"], g["n"]) for g in out["governorates"]] == [
        ("sfax", 2),
        ("ariana", 1),
        ("tunis", 1),
    ]
    assert out["governorates"][0]["name"]["fr"]
    assert out["sources"] == {"all": 6, "market": 5, "book": 1}

    only_book = await board(api, w, source="book")
    assert [column(only_book, k)["count"] for k in KEYS] == [1, 0, 0, 0, 0]
    assert only_book["sources"] == {"all": 6, "market": 5, "book": 1}  # the other filter only
    assert only_book["governorates"] == []  # a book order has no governorate
    only_market = await board(api, w, source="market")
    assert [column(only_market, k)["count"] for k in KEYS] == [1, 1, 2, 0, 1]

    sfax = await board(api, w, governorate="sfax")
    assert [column(sfax, k)["count"] for k in KEYS] == [0, 1, 1, 0, 0]
    assert sfax["sources"] == {"all": 2, "market": 2, "book": 0}  # follows the governorate
    assert len(sfax["governorates"]) == 3  # follows the source filter, not its own
    both = await board(api, w, source="market", governorate="tunis")
    assert [column(both, k)["count"] for k in KEYS] == [0, 0, 1, 0, 0]

    r = await api.get(BOARD, params={"governorate": "atlantis"}, headers=w.shop.headers)
    assert r.status_code == 422 and code(r) == "unknown_governorate"
    r = await api.get(BOARD, params={"source": "radio"}, headers=w.shop.headers)
    assert r.status_code == 422


async def test_a_column_shows_at_most_its_setting_and_counts_them_all(api, session, world):
    w = world
    for hours in (5, 4, 3, 2):
        await place(session, w, created_ago=timedelta(hours=hours))
    for _ in range(4):
        await place(session, w, steps=("declined",))
    session.add(Setting(key="orders_board_column_max", value=2))
    session.add(Setting(key="orders_board_done_max", value=3))
    await session.commit()
    out = await board(api, w)
    confirm = column(out, "to_confirm")
    assert confirm["count"] == 4 and len(confirm["items"]) == 2
    done = column(out, "done")
    assert done["count"] == 4 and len(done["items"]) == 3
    # the oldest are the ones shown first
    created = [i["created_at"] for i in confirm["items"]]
    assert created == sorted(created)


async def test_the_days_of_the_done_column_are_a_setting(api, session, world):
    w = world
    await place(session, w, steps=("declined",), step_ago=timedelta(days=10))
    assert column(await board(api, w), "done")["count"] == 1
    session.add(Setting(key="orders_board_done_days", value=7))
    await session.commit()
    assert column(await board(api, w), "done")["count"] == 0


async def test_the_board_carries_the_last_message_and_the_unread_count(api, session, world):
    from tests.db.conversations_world import open_conversation, say

    w = world
    order = await place(session, w, steps=("confirmed",))
    conv = await open_conversation(api, w.buyer_headers, order_id=str(order.id))
    await say(api, w.buyer_headers, conv["id"], "Vous livrez après 17 h ?")
    row = column(await board(api, w), "to_prepare")["items"][0]
    assert row["unread"] == 1
    assert row["last_message"]["preview"] == "Vous livrez après 17 h ?"
    assert row["last_message"]["mine"] is False


async def test_the_board_is_the_stores_own(api, session, signup, verified_stores, world):
    w = world
    await place(session, w, steps=("confirmed",))
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    r = await api.get(BOARD, headers=other.headers)
    assert r.status_code == 200
    assert [c["count"] for c in r.json()["columns"]] == [0, 0, 0, 0, 0]
    assert r.json()["sources"] == {"all": 0, "market": 0, "book": 0}
    # a buyer has no store, a visitor no session
    headers, _ = await buyer(session, signup)
    r = await api.get(BOARD, headers=headers)
    assert r.status_code == 404 and code(r) == "no_store"
    assert (await api.get(BOARD)).status_code == 401
