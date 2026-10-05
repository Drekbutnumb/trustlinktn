"""The buyer's record and "Qui a regardé" (ACC-2).

Hard rules under test: the record is facts over her orders in every store, never a score; it is
private (she reads it, and a store reads it only through her profile inside an order confirmed with
her, watermarked, each display logged and shown to her); the numbers a store reads are the ones she
reads (one function with the order page); only reports a moderator reviewed count; she sees every
store that looked, from every log."""

import re
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.tz import TUNIS
from app.models.claims import Claim
from app.models.commerce import Order, OrderContactView
from app.models.ownership import OwnershipPeriod
from app.models.system import Lookup, Setting
from app.models.users import User
from app.services.market_orders.buyer_record import buyer_facts, month_keys
from app.services.market_orders.common import CONTEST_NOTE
from tests.db.market_world import API, buyer, open_store
from tests.db.profiles_world import (
    ME,
    STORE_ORDERS,
    World,
    code,
    deliver,
    logged,
    make_world,
    note,
    place,
    public,
    record,
    store_view,
)
from tests.db.test_lookup import store_reports_buyer
from tests.db.test_moderation import staff
from tests.db.test_threads import reply

BUYER = "22111111"  # the phone seller-to-buyer claims target


@pytest.fixture
async def w(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores, phone=BUYER)


async def views(api, headers, **params) -> dict:
    r = await api.get(f"{ME}/record/views", headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def ago(**kw) -> datetime:
    return datetime.now(UTC) - timedelta(**kw)


async def stamp(session, row, at: datetime) -> None:
    """Move a log row to a known time (so the order of the lists is exact)."""
    await session.execute(update(type(row)).where(type(row).id == row.id).values(created_at=at))
    await session.commit()


# ---------- the numbers ----------


async def test_a_new_buyers_record_is_all_zeros(api, w):
    rec = await record(api, w.buyer_headers)
    assert set(rec) == {
        "record_number",
        "as_of",
        "account_state",
        "orders",
        "reports",
        "how_it_went",
    }
    assert re.fullmatch(r"TL-[0-9A-F]{6}", rec["record_number"])
    state = rec["account_state"]
    assert state["status"] == "active" and state["phone_confirmed"] is True
    assert state["email_confirmed"] is False and state["since"]
    orders = rec["orders"]
    assert {k: v for k, v in orders.items() if k != "by_month"} == {
        "placed": 0,
        "confirmed": 0,
        "in_progress": 0,
        "finished": 0,
        "received": 0,
        "said_received_median_hours": None,
        "returned_or_refused": 0,
        "not_picked_up": 0,
        "contested": 0,
    }
    assert len(orders["by_month"]) == 12 and all(m["n"] == 0 for m in orders["by_month"])
    assert rec["reports"] == {"reviewed": 0, "stores": 0, "answered": 0}
    assert rec["how_it_went"] == {"good": 0, "problem": 0}


async def test_the_record_number_is_stable_and_hers_alone(api, session, signup, w):
    first = (await record(api, w.buyer_headers))["record_number"]
    assert (await record(api, w.buyer_headers))["record_number"] == first
    other_headers, _ = await buyer(session, signup)
    assert (await record(api, other_headers))["record_number"] != first


async def test_the_record_counts_her_orders_in_every_store_as_facts(
    api, session, signup, verified_stores, w
):
    other_shop = await open_store(session, signup, verified_stores, name="Autre Boutique")
    stranger = World(w.shop, *(await buyer(session, signup)), "x", w.product)

    await place(session, w)  # placed, nobody answered yet
    await place(session, w, "cancelled")  # placed, never confirmed
    await place(session, w, "confirmed")  # in progress
    await place(session, w, "confirmed", "shipped")  # in progress
    e = await deliver(
        session, await place(session, w, "confirmed"), received_after=timedelta(hours=4)
    )
    f = await deliver(
        session,
        await place(session, w, "confirmed"),
        received_after=timedelta(hours=30),
        went_well=False,
    )
    g = await deliver(
        session, await place(session, w, "confirmed"), received_after=timedelta(hours=72)
    )
    await note(session, g, "received by itself, no answer after 3 days")  # the timer, not her
    h = await place(session, w, "confirmed", "shipped", "returned")
    await note(session, h, f"{CONTEST_NOTE}: je n'étais pas là")
    await place(session, w, "confirmed", "shipped", "refused")
    await place(session, w, "confirmed", "not_picked_up", mode="pickup")
    await deliver(  # delivered, she has not answered yet (nor has the store)
        session,
        await place(session, w, "confirmed"),
        received_after=None,
        as_pictured=None,
        went_well=None,
    )
    old = await deliver(  # another store, long ago
        session,
        await place(session, w, "confirmed", shop=other_shop),
        delivered_ago=timedelta(days=100),
        received_after=timedelta(hours=20),
    )
    await deliver(session, await place(session, stranger, "confirmed"))  # not hers

    rec = await record(api, w.buyer_headers)
    orders = rec["orders"]
    assert {k: v for k, v in orders.items() if k != "by_month"} == {
        "placed": 12,
        "confirmed": 10,
        "in_progress": 3,  # confirmed, shipped, delivered without her answer
        "finished": 4,  # e, f, g, old: she said "reçu" and how it went is shown
        "received": 4,
        "said_received_median_hours": 20.0,  # 4h, 20h, 30h: the timer's 72h is not hers
        "returned_or_refused": 2,
        "not_picked_up": 1,
        "contested": 1,  # of the three misses, the one she answered
    }
    assert rec["how_it_went"] == {"good": 3, "problem": 1}
    assert e.id and f.id
    # The months: a month per confirmed order, Tunis time, oldest first, this month last.
    by_month = {m["month"]: m["n"] for m in orders["by_month"]}
    confirmed_at = await session.scalars(
        select(Order.confirmed_at)
        .where(Order.confirmed_at.is_not(None))
        .where(Order.buyer_user_id == w.buyer_id)
    )
    expected: dict[str, int] = {}
    for at in confirmed_at:
        key = at.astimezone(TUNIS).strftime("%Y-%m")
        expected[key] = expected.get(key, 0) + 1
    assert [m["month"] for m in orders["by_month"]] == month_keys(datetime.now(UTC), 12)
    assert {k: v for k, v in by_month.items() if v} == expected
    assert sum(by_month.values()) == 10 and old.id


async def test_a_record_never_holds_a_score_a_label_or_a_rank(api, session, w):
    await deliver(session, await place(session, w, "confirmed"))
    raw = (await api.get(f"{ME}/record", headers=w.buyer_headers)).text.lower()
    for word in ("score", "rank", "reliab", "trust", "scam", "fraud", "guilty", "level", "tier"):
        assert word not in raw, word


async def test_the_months_drawn_are_a_setting(api, session, w):
    session.add(Setting(key="profile_record_months", value=6))
    await session.commit()
    assert len((await record(api, w.buyer_headers))["orders"]["by_month"]) == 6


async def test_the_order_page_and_the_record_read_one_function(
    api, session, signup, w, verified_stores
):
    """What the store's order page shows (her OTHER orders) and what she reads (all her orders)
    are the same counts: here the viewed order adds nothing to them, so they agree."""
    other_shop = await open_store(session, signup, verified_stores, name="Autre Boutique")
    await deliver(session, await place(session, w, "confirmed"), received_after=timedelta(hours=3))
    miss = await place(session, w, "confirmed", "shipped", "returned")
    await note(session, miss, f"{CONTEST_NOTE}: colis refusé par erreur")
    await place(session, w, "confirmed", "not_picked_up", mode="pickup", shop=other_shop)
    await deliver(
        session,
        await place(session, w, "confirmed", shop=other_shop),
        went_well=True,
    )
    viewed = await place(session, w, "confirmed")

    detail = (await api.get(f"{STORE_ORDERS}/{viewed.id}", headers=w.shop.headers)).json()
    page_record = detail["buyer_record"]
    mine = await record(api, w.buyer_headers)
    assert page_record == {
        "orders_received": mine["orders"]["received"],
        "orders_returned": mine["orders"]["returned_or_refused"],
        "not_picked_up": mine["orders"]["not_picked_up"],
        "went_well": mine["how_it_went"]["good"],
        "contested": mine["orders"]["contested"],
    }
    assert page_record["orders_received"] == 2 and page_record["contested"] == 1


async def test_buyer_facts_can_leave_one_order_out(session, w):
    kept = await deliver(session, await place(session, w, "confirmed"))
    left = await deliver(session, await place(session, w, "confirmed"))
    user = await session.get_one(User, w.buyer_id)
    both = await buyer_facts(session, identifier_id=user.phone_identifier_id, user_id=user.id)
    one = await buyer_facts(
        session,
        identifier_id=user.phone_identifier_id,
        user_id=user.id,
        exclude_order_id=left.id,
        months=0,
    )
    assert both.finished == 2 and one.finished == 1 and one.by_month == []
    assert kept.id != left.id


async def test_the_same_phone_without_an_account_link_is_the_same_buyer(session, w):
    """A book order has no account until the buyer confirms: her phone identifier is enough."""
    order = await place(session, w, "confirmed")
    await session.execute(update(Order).where(Order.id == order.id).values(buyer_user_id=None))
    await session.commit()
    user = await session.get_one(User, w.buyer_id)
    facts = await buyer_facts(session, identifier_id=user.phone_identifier_id, user_id=user.id)
    assert facts.placed == 1 and facts.confirmed == 1


def test_the_months_are_counted_back_from_this_one():
    now = datetime(2026, 2, 10, 12, 0, tzinfo=UTC)
    assert month_keys(now, 4) == ["2025-11", "2025-12", "2026-01", "2026-02"]
    assert month_keys(now, 1) == ["2026-02"]
    assert month_keys(now, 0) == []
    # Tunis time: the last minutes of January in UTC are already February in Tunisia.
    assert month_keys(datetime(2026, 1, 31, 23, 30, tzinfo=UTC), 2) == ["2026-01", "2026-02"]


async def test_a_suspended_account_still_reads_its_record(api, session, w):
    await session.execute(update(User).where(User.id == w.buyer_id).values(status="suspended"))
    await session.commit()
    assert (await record(api, w.buyer_headers))["account_state"]["status"] == "suspended"


# ---------- reports a moderator reviewed ----------


async def test_only_reviewed_seller_to_buyer_claims_count_and_she_sees_what_a_store_sees(
    api, session, signup, verified_stores, w
):
    claim_id = await store_reports_buyer(api, signup, session, verified_stores)
    # Not reviewed yet (published under review): it does not show, it would reveal itself.
    assert (await record(api, w.buyer_headers))["reports"] == {
        "reviewed": 0,
        "stores": 0,
        "answered": 0,
    }
    await review(session, claim_id)  # a moderator opened it: reviewed
    assert (await record(api, w.buyer_headers))["reports"] == {
        "reviewed": 1,
        "stores": 1,
        "answered": 0,
    }
    # She answers: counted as answered.
    r = await reply(api, w.buyer_headers, claim_id, "response")
    assert r.status_code == 201, r.text
    assert (await record(api, w.buyer_headers))["reports"] == {
        "reviewed": 1,
        "stores": 1,
        "answered": 1,
    }
    # The verified store that checks her number reads the same count.
    checker, checker_id = await signup("55123456")
    await verified_stores.add(checker_id)
    report = (await api.post(f"{API}/lookup/phone", json={"phone": BUYER}, headers=checker)).json()[
        "buyer_report"
    ]
    assert report["total"] == 1 and report["distinct_stores"] == 1
    assert report["items"][0]["buyer_replied"] is True


async def test_a_dismissed_claim_is_not_in_her_record(api, session, signup, verified_stores, w):
    claim_id = await store_reports_buyer(api, signup, session, verified_stores)
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(visibility="public", status="removed_by_moderation", outcome_code="dismissed")
    )
    await session.commit()
    assert (await record(api, w.buyer_headers))["reports"]["reviewed"] == 0


async def test_claims_about_another_number_are_not_hers(api, session, signup, verified_stores, w):
    claim_id = await store_reports_buyer(api, signup, session, verified_stores)
    await review(session, claim_id)
    other_headers, _ = await buyer(session, signup)
    assert (await record(api, other_headers))["reports"]["reviewed"] == 0


# ---------- a store reads her record through her profile ----------


async def test_a_store_with_a_confirmed_order_reads_her_record_watermarked_and_logged(
    api, session, w
):
    await deliver(session, await place(session, w, "confirmed"))
    order = await place(session, w, "confirmed")
    r = await store_view(api, w, order)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["viewer"] == {"signed_in": True, "is_self": False, "record_visible": True}
    assert body["order"] == {
        "id": str(order.id),
        "reference": order.reference,
        "status": "confirmed",
    }
    assert re.fullmatch(
        rf"VU PAR CHIC STORE · {order.reference} · \d\d/\d\d/\d{{4}} \d\d:\d\d", body["watermark"]
    )
    assert body["record"]["orders"]["finished"] == 1
    # Logged for her: a `record` line of this order by the store's account.
    [row] = await logged(session, order, "record")
    assert row.viewer_user_id == w.shop.user_id
    # And she sees it.
    seen = await views(api, w.buyer_headers)
    assert [(i["what"], i["why"], i["order_reference"]) for i in seen["items"]] == [
        ("record", "order", order.reference)
    ]
    assert seen["items"][0]["store"] == {"name": "Chic Store", "slug": "chic-store"}


async def test_the_store_reads_the_numbers_she_reads(api, session, w):
    await deliver(session, await place(session, w, "confirmed"), received_after=timedelta(hours=6))
    miss = await place(session, w, "confirmed", "shipped", "returned")
    await note(session, miss, f"{CONTEST_NOTE}: erreur")
    order = await place(session, w, "confirmed")
    theirs = (await store_view(api, w, order)).json()["record"]
    mine = await record(api, w.buyer_headers)
    for rec in (theirs, mine):
        rec.pop("as_of")
    assert theirs == mine


async def test_a_page_that_reloads_writes_one_line_not_a_flood(api, session, w):
    order = await place(session, w, "confirmed")
    for _ in range(3):
        assert (await store_view(api, w, order)).json()["viewer"]["record_visible"] is True
    [row] = await logged(session, order, "record")
    await stamp(session, row, ago(minutes=11))  # past the window: a new display
    await store_view(api, w, order)
    assert len(await logged(session, order, "record")) == 2
    session.add(Setting(key="profile_record_log_minutes", value=0))
    await session.commit()
    await store_view(api, w, order)
    await store_view(api, w, order)
    assert len(await logged(session, order, "record")) == 4  # 0 = every read


async def test_without_a_confirmed_order_the_store_reads_the_public_profile_only(
    api, session, signup, verified_stores, w
):
    plain = (await public(api, w.nickname)).json()
    other_shop = await open_store(session, signup, verified_stores, name="Autre Boutique")
    pending = await place(session, w)  # placed, the store did not confirm
    declined = await place(session, w, "declined")
    cancelled = await place(session, w, "cancelled")
    theirs = await place(session, w, "confirmed", shop=other_shop)  # an order of ANOTHER store
    cases = {
        "pending": (w.shop.headers, str(pending.id)),
        "declined": (w.shop.headers, str(declined.id)),
        "cancelled": (w.shop.headers, str(cancelled.id)),
        "another store's order": (w.shop.headers, str(theirs.id)),
        "unknown order": (w.shop.headers, str(uuid.uuid4())),
    }
    for name, (headers, order_id) in cases.items():
        r = await public(api, w.nickname, headers, order_id=order_id)
        assert r.status_code == 200, name
        body = r.json()
        # Nothing says why: the same answer as the plain public view, for a store.
        assert body["record"] is None and body["order"] is None and body["watermark"] is None, name
        assert body["viewer"] == {"signed_in": True, "is_self": False, "record_visible": False}
        assert {k: v for k, v in body.items() if k != "viewer"} == {
            k: v for k, v in plain.items() if k != "viewer"
        }, name
    assert await logged(session) == []  # a refusal never logs anything


async def test_the_other_store_reads_it_for_its_own_order_only(
    api, session, signup, verified_stores, w
):
    other_shop = await open_store(session, signup, verified_stores, name="Autre Boutique")
    mine = await place(session, w, "confirmed")
    theirs = await place(session, w, "confirmed", shop=other_shop)
    # Chic Store with the other store's order id, and the other store with Chic's: public only.
    assert (await store_view(api, w, theirs)).json()["record"] is None
    assert (await store_view(api, w, mine, other_shop.headers)).json()["record"] is None
    assert (await store_view(api, w, theirs, other_shop.headers)).json()["record"] is not None
    [row] = await logged(session)
    assert row.order_id == theirs.id and row.viewer_user_id == other_shop.user_id


async def test_nobody_else_gets_the_record_with_an_order_id(
    api, session, signup, verified_stores, w
):
    order = await place(session, w, "confirmed")
    stranger_headers, _ = await buyer(session, signup)
    cases = {
        "signed out": None,
        "another buyer": stranger_headers,
        "herself": w.buyer_headers,
    }
    for name, headers in cases.items():
        body = (await store_view(api, w, order, headers)).json()
        assert body["record"] is None and body["watermark"] is None, name
        assert body["viewer"]["record_visible"] is False, name
    # An account that asked for a store but is not verified has a buyer's rights only.
    unverified, _ = await signup("22888777")
    assert (await store_view(api, w, order, unverified)).json()["record"] is None
    assert await logged(session) == []


async def test_a_suspended_store_reads_nothing(api, session, w):
    order = await place(session, w, "confirmed")
    await session.execute(update(User).where(User.id == w.shop.user_id).values(status="suspended"))
    await session.commit()
    assert (await store_view(api, w, order)).json()["record"] is None
    assert await logged(session) == []


async def test_the_record_closes_with_the_access_window(api, session, w):
    order = await place(session, w, "confirmed")
    assert (await store_view(api, w, order)).json()["record"] is not None
    await session.execute(
        update(Order).where(Order.id == order.id).values(access_until=ago(days=1))
    )
    await session.commit()
    body = (await store_view(api, w, order)).json()
    assert body["record"] is None and body["order"] is None
    # An order delivered long ago: its window ran out too.
    old = await deliver(
        session, await place(session, w, "confirmed"), delivered_ago=timedelta(days=30)
    )
    await session.execute(update(Order).where(Order.id == old.id).values(access_until=None))
    await session.commit()
    assert (await store_view(api, w, old)).json()["record"] is None


async def test_a_bad_order_id_is_a_422_not_a_hint(api, w):
    r = await public(api, w.nickname, w.shop.headers, order_id="not-a-uuid")
    assert r.status_code == 422 and code(r) == "invalid_input"


async def test_a_stores_own_nickname_never_carries_a_record(api, session, w):
    nick = (await session.get_one(User, w.shop.user_id)).nickname
    order = await place(session, w, "confirmed")
    body = (await public(api, nick, w.shop.headers, order_id=str(order.id))).json()
    assert body == {"kind": "store", "nickname": nick, "slug": "chic-store"}


# ---------- Qui a regardé ----------


async def test_qui_a_regarde_merges_the_logs_newest_first(api, session, signup, verified_stores, w):
    other_shop = await open_store(session, signup, verified_stores, name="Autre Boutique")
    a = await place(session, w, "confirmed")
    b = await place(session, w, "confirmed", shop=other_shop)

    # Chic Store reads her record, her phone and her address on order a (the store's own routes).
    assert (await api.get(f"{STORE_ORDERS}/{a.id}", headers=w.shop.headers)).status_code == 200
    for field in ("phone", "address"):
        r = await api.post(
            f"{STORE_ORDERS}/{a.id}/contact", json={"field": field}, headers=w.shop.headers
        )
        assert r.status_code == 200, r.text
    # The other store reads her record through her profile.
    assert (await store_view(api, w, b, other_shop.headers)).json()["record"] is not None
    # A verified store checks her number (a buyer report).
    checker, checker_id = await signup("55123456")
    checker_store = await verified_stores.add(checker_id)
    await open_store_details(session, checker_store, checker_id, "Boutique Contrôle")
    r = await api.post(f"{API}/lookup/phone", json={"phone": BUYER}, headers=checker)
    assert r.status_code == 200 and r.json()["buyer_report"]["watermark"]

    rows = await logged(session)
    lookup = await session.scalar(select(Lookup).where(Lookup.purpose == "buyer_check"))
    stamps = [ago(hours=5), ago(hours=4), ago(hours=3), ago(hours=2)]
    # rows: a/record, a/phone, a/address (Chic Store), then b/record (the other store)
    by_field = {(r.order_id, r.field): r for r in rows}
    order_of_rows = [
        by_field[(a.id, "record")],
        by_field[(a.id, "phone")],
        by_field[(a.id, "address")],
        by_field[(b.id, "record")],
    ]
    for row, at in zip(order_of_rows, stamps, strict=True):
        await stamp(session, row, at)
    await stamp(session, lookup, ago(hours=1))

    page = await views(api, w.buyer_headers)
    got = [(i["what"], i["why"], i["store"]["name"], i["order_reference"]) for i in page["items"]]
    assert got == [
        ("buyer_report", "buyer_report", "Boutique Contrôle", None),
        ("record", "order", "Autre Boutique", b.reference),
        ("address", "order", "Chic Store", a.reference),
        ("phone", "order", "Chic Store", a.reference),
        ("record", "order", "Chic Store", a.reference),
    ]
    assert page["next_cursor"] is None
    assert [i["at"] for i in page["items"]] == sorted(
        (i["at"] for i in page["items"]), reverse=True
    )
    assert page["items"][1]["store"]["slug"] == "autre-boutique"


async def open_store_details(session, profile, user_id, name):
    from datetime import UTC, datetime

    from app.models.stores import StoreDetails

    session.add(
        StoreDetails(
            profile_id=profile.id,
            owner_user_id=uuid.UUID(str(user_id)),
            name=name,
            slug=name.lower().replace(" ", "-"),
            status="open",
            opened_at=datetime.now(UTC),
        )
    )
    await session.commit()


async def test_qui_a_regarde_pages_across_both_logs_without_repeats(
    api, session, signup, verified_stores, w
):
    order = await place(session, w, "confirmed")
    rows = []
    for _ in range(3):
        row = OrderContactView(order_id=order.id, viewer_user_id=w.shop.user_id, field="record")
        session.add(row)
        await session.flush()
        rows.append(row)
    await session.commit()
    checker, checker_id = await signup("55123456")
    await open_store_details(
        session, await verified_stores.add(checker_id), checker_id, "Boutique Contrôle"
    )
    for _ in range(2):
        assert (
            await api.post(f"{API}/lookup/phone", json={"phone": BUYER}, headers=checker)
        ).status_code == 200
    lookups = list(await session.scalars(select(Lookup).where(Lookup.purpose == "buyer_check")))
    # interleave: view, lookup, view, lookup, view (oldest to newest, one hour apart)
    mixed = [rows[0], lookups[0], rows[1], lookups[1], rows[2]]
    for i, row in enumerate(mixed):
        await stamp(session, row, ago(hours=10 - i))

    seen, cursor = [], None
    for _ in range(5):
        page = await views(api, w.buyer_headers, limit=2, **({"cursor": cursor} if cursor else {}))
        seen += [i["id"] for i in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == [str(r.id) for r in reversed(mixed)]
    bad = await api.get(f"{ME}/record/views", headers=w.buyer_headers, params={"cursor": "x"})
    assert bad.status_code == 422 and code(bad) == "invalid_cursor"


async def test_qui_a_regarde_lists_only_what_looked_at_her_as_a_store(
    api, session, signup, verified_stores, w
):
    # A moderator's check carries no watermark (staff reading is audited elsewhere): not listed.
    mod_headers, _ = await staff(signup, session, "22000888")
    assert (
        await api.post(f"{API}/lookup/phone", json={"phone": BUYER}, headers=mod_headers)
    ).status_code == 200
    # A member without a store sees no buyer side: a plain seller check, not listed.
    member, _ = await signup("55123457")
    await api.post(f"{API}/lookup/phone", json={"phone": BUYER}, headers=member)
    # She checks her own number: not a look from anyone else.
    await api.post(f"{API}/lookup/phone", json={"phone": BUYER}, headers=w.buyer_headers)
    # Another buyer's order views.
    stranger = World(w.shop, *(await buyer(session, signup)), "x", w.product)
    their_order = await place(session, stranger, "confirmed")
    await api.get(f"{STORE_ORDERS}/{their_order.id}", headers=w.shop.headers)
    assert (await views(api, w.buyer_headers))["items"] == []
    assert len(await logged(session, their_order, "record")) == 1


async def test_a_store_that_no_longer_has_its_page_open_is_still_named(
    api, session, signup, verified_stores, w
):
    checker, checker_id = await signup("55123456")
    profile = await verified_stores.add(checker_id)
    await open_store_details(session, profile, checker_id, "Boutique Vendue")
    await api.post(f"{API}/lookup/phone", json={"phone": BUYER}, headers=checker)
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.user_id == uuid.UUID(str(checker_id)))
        .values(ended_at=datetime.now(UTC))
    )
    await session.commit()
    [item] = (await views(api, w.buyer_headers))["items"]
    assert item["store"]["name"] == "Boutique Vendue" and item["why"] == "buyer_report"


async def test_the_log_is_hers_and_needs_her_account(api, session, w):
    assert (await api.get(f"{ME}/record/views")).status_code == 401
    order = await place(session, w, "confirmed")
    await api.get(f"{STORE_ORDERS}/{order.id}", headers=w.shop.headers)
    count = await session.scalar(select(func.count()).select_from(OrderContactView))
    assert count == 1
    assert len((await views(api, w.buyer_headers))["items"]) == 1
    # The store cannot read the log of the buyer: it is not an order route of the store.
    assert (await api.get(f"{ME}/record/views", headers=w.shop.headers)).json()["items"] == []


async def review(session, claim_id) -> None:
    """A moderator reviewed the claim: public, open for the buyer's answer, no longer
    "published under review"."""
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(visibility="public", status="awaiting_response", unverified_published_at=None)
    )
    await session.commit()


async def test_an_order_of_another_buyer_opens_nothing_on_this_profile(
    api, session, signup, verified_stores, w
):
    stranger = World(w.shop, *(await buyer(session, signup)), "x", w.product)
    their_order = await place(session, stranger, "confirmed")  # same store, another buyer
    mine = await place(session, w, "confirmed")
    body = (await store_view(api, w, their_order)).json()
    assert body["record"] is None and body["order"] is None
    assert await logged(session) == []
    # ...and hers opens hers, not theirs.
    assert (await store_view(api, w, mine)).json()["record"] is not None
    # Her record counts only her orders.
    assert (await record(api, w.buyer_headers))["orders"]["placed"] == 1


async def test_an_order_book_order_the_buyer_confirmed_opens_the_record_too(api, session, w):
    order = await place(session, w, "confirmed")
    await session.execute(
        update(Order).where(Order.id == order.id).values(source="book", confirmed_at=None)
    )
    await session.commit()
    body = (await store_view(api, w, order)).json()
    assert body["record"] is not None and body["order"]["id"] == str(order.id)
    # Not confirmed by the buyer yet: nothing.
    await session.execute(update(Order).where(Order.id == order.id).values(buyer_confirmed_at=None))
    await session.commit()
    assert (await store_view(api, w, order)).json()["record"] is None
