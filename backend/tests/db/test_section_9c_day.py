"""Section 9c, K1 and K2: the day the buyer proposed ("Je ne serai pas là") shows on both order
details until the store answers it by setting the expected day, which tells the buyer."""

import json
from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.core.tz import tunis_today
from app.models.commerce import Order, OrderContactView, OrderEvent
from app.models.system import Setting
from app.services.preferences.groups import group_by_code, sentence
from tests.db.market_world import API, code
from tests.db.store_order_world import STORE, World, fresh, make_world, place, told

pytestmark = pytest.mark.integration

MINE = f"{API}/me/orders"


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    await session.merge(Setting(key="messages_per_minute", value=1000))  # its own test elsewhere
    await session.commit()
    return await make_world(session, signup, verified_stores)


async def events_of(session, order: Order, kind: str) -> list[OrderEvent]:
    return list(
        await session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == order.id, OrderEvent.note.like(f"{kind}:%"))
            .order_by(OrderEvent.created_at, OrderEvent.id)
            .execution_options(populate_existing=True)
        )
    )


async def ask(api, w: World, order: Order, day, note=None):
    body = {"day": day.isoformat(), **({"note": note} if note is not None else {})}
    r = await api.post(f"{MINE}/{order.id}/another-day", json=body, headers=w.buyer_headers)
    assert r.status_code == 200, r.text
    return r


async def set_day(api, w: World, order: Order, day, headers=None):
    return await api.patch(
        f"{STORE}/{order.id}/expected",
        json={"day": day.isoformat()},
        headers=headers or w.shop.headers,
    )


async def buyer_view(api, w: World, order: Order) -> dict:
    r = await api.get(f"{MINE}/{order.id}", headers=w.buyer_headers)
    assert r.status_code == 200, r.text
    return r.json()


async def store_view(api, w: World, order: Order) -> dict:
    r = await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- K1: the proposal on both details ----------


async def test_a_proposal_shows_on_both_details_until_the_store_answers(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    assert (await buyer_view(api, w, order))["another_day"] is None
    assert (await store_view(api, w, order))["another_day"] is None

    day = tunis_today() + timedelta(days=3)
    await ask(api, w, order, day, "Après 18h, s'il vous plaît")
    for view in (await buyer_view(api, w, order), await store_view(api, w, order)):
        proposal = view["another_day"]
        assert proposal["day"] == day.isoformat()
        assert proposal["note"] == "Après 18h, s'il vous plaît"
        assert proposal["at"]
    # her own detail also comes back with it in the answer of the move
    again = await ask(api, w, order, day + timedelta(days=1))
    assert again.json()["order"]["another_day"]["day"] == (day + timedelta(days=1)).isoformat()


async def test_the_newest_proposal_is_the_one_shown_and_its_words_are_masked(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))
    first = tunis_today() + timedelta(days=1)
    second = tunis_today() + timedelta(days=4)
    await ask(api, w, order, first, "Le matin")
    await ask(api, w, order, second, "Appelez le 55 123 456 avant de passer")
    for view in (await buyer_view(api, w, order), await store_view(api, w, order)):
        proposal = view["another_day"]
        assert proposal["day"] == second.isoformat()
        assert "55 123 456" not in proposal["note"] and "55123456" not in proposal["note"]
        assert "Appelez le" in proposal["note"]
    # a proposal without words has a null note
    third = tunis_today() + timedelta(days=2)
    await ask(api, w, order, third)
    proposal = (await store_view(api, w, order))["another_day"]
    assert proposal["day"] == third.isoformat() and proposal["note"] is None


async def test_no_proposal_shows_once_the_order_cannot_change_its_day(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))
    await ask(api, w, order, tunis_today() + timedelta(days=2))
    assert (await store_view(api, w, order))["another_day"] is not None
    # the parcel arrived: the proposal is moot
    delivered = await api.post(f"{STORE}/{order.id}/delivered", json={}, headers=w.shop.headers)
    assert delivered.status_code == 200, delivered.text
    assert (await store_view(api, w, order))["another_day"] is None
    assert (await buyer_view(api, w, order))["another_day"] is None


# ---------- K2: the store sets the expected day ----------


async def test_the_store_sets_the_day_and_the_proposal_is_answered(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    before = (await fresh(session, order)).expected_on
    day = tunis_today() + timedelta(days=3)
    await ask(api, w, order, day, "Je suis absente avant")

    r = await set_day(api, w, order, day)
    assert r.status_code == 200, r.text
    detail = r.json()
    assert detail["another_day"] is None and detail["expected_on"] == day.isoformat()
    assert detail["delivery"]["expected_on"] == day.isoformat()
    assert detail["status"] == "confirmed"
    # this answer is not a reading of the buyer's data: no record, nothing logged
    assert detail["buyer_record"] is None
    assert (
        await session.scalar(
            select(func.count())
            .select_from(OrderContactView)
            .where(OrderContactView.order_id == order.id)
        )
        == 0
    )

    order = await fresh(session, order)
    assert order.expected_on == day and order.status == "confirmed"
    [event] = await events_of(session, order, "expected_changed")
    assert event.status == "confirmed" and event.actor_user_id == w.shop.user_id
    assert json.loads(event.note.partition(": ")[2]) == {
        "old": before.isoformat(),
        "new": day.isoformat(),
    }
    # the buyer is told, with ids and days only (no words, no name)
    assert await told(session, w.buyer_id, "order.expected_changed") == [
        {
            "order_id": str(order.id),
            "expected_on": day.isoformat(),
            "previous_expected_on": before.isoformat(),
        }
    ]
    assert await told(session, w.shop.user_id, "order.expected_changed") == []
    # both sides read the new day and no proposal
    mine = await buyer_view(api, w, order)
    assert mine["another_day"] is None and mine["expected_on"] == day.isoformat()
    assert (await store_view(api, w, order))["another_day"] is None
    # her history carries no notes: the event is not read out to her
    assert all(h["note"] is None for h in mine["history"])


async def test_the_store_may_set_a_day_other_than_the_proposed_one(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))
    proposed = tunis_today() + timedelta(days=2)
    chosen = tunis_today() + timedelta(days=5)
    await ask(api, w, order, proposed)
    r = await set_day(api, w, order, chosen)
    assert r.status_code == 200, r.text
    assert r.json()["expected_on"] == chosen.isoformat() and r.json()["another_day"] is None
    assert (await buyer_view(api, w, order))["expected_on"] == chosen.isoformat()


async def test_a_new_proposal_after_an_answer_shows_again(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    first = tunis_today() + timedelta(days=2)
    second = tunis_today() + timedelta(days=6)
    await ask(api, w, order, first)
    assert (await set_day(api, w, order, first)).json()["another_day"] is None
    await ask(api, w, order, second, "Finalement plus tard")
    proposal = (await store_view(api, w, order))["another_day"]
    assert proposal["day"] == second.isoformat() and proposal["note"] == "Finalement plus tard"
    assert (await buyer_view(api, w, order))["another_day"]["day"] == second.isoformat()
    assert (await set_day(api, w, order, second)).json()["another_day"] is None
    assert len(await events_of(session, order, "expected_changed")) == 2
    assert len(await told(session, w.buyer_id, "order.expected_changed")) == 2


async def test_the_same_day_again_changes_nothing_unless_it_answers_a_proposal(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    same = (await fresh(session, order)).expected_on
    # nothing waits and the day is the one already set: no event, nobody told
    r = await set_day(api, w, order, same)
    assert r.status_code == 200 and r.json()["expected_on"] == same.isoformat()
    assert await events_of(session, order, "expected_changed") == []
    assert await told(session, w.buyer_id, "order.expected_changed") == []
    # a proposal for that very day is answered by confirming it: the event and the notice follow
    await ask(api, w, order, same)
    r = await set_day(api, w, order, same)
    assert r.status_code == 200 and r.json()["another_day"] is None
    [event] = await events_of(session, order, "expected_changed")
    assert json.loads(event.note.partition(": ")[2]) == {
        "old": same.isoformat(),
        "new": same.isoformat(),
    }
    assert len(await told(session, w.buyer_id, "order.expected_changed")) == 1


async def test_a_pickup_order_without_an_expected_day_can_be_given_one(api, session, world):
    w = world
    order = await place(session, w, mode="pickup", steps=("confirmed",))
    assert (await fresh(session, order)).expected_on is None
    day = tunis_today() + timedelta(days=2)
    r = await set_day(api, w, order, day)
    assert r.status_code == 200, r.text
    [event] = await events_of(session, order, "expected_changed")
    assert json.loads(event.note.partition(": ")[2]) == {"old": None, "new": day.isoformat()}
    # no previous day to tell
    assert await told(session, w.buyer_id, "order.expected_changed") == [
        {"order_id": str(order.id), "expected_on": day.isoformat()}
    ]


async def test_the_day_is_today_at_the_earliest_and_a_setting_at_the_latest(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    today = tunis_today()
    bad = await set_day(api, w, order, today - timedelta(days=1))
    assert bad.status_code == 422 and code(bad) == "day_invalid"
    assert (await set_day(api, w, order, today)).status_code == 200
    assert (await set_day(api, w, order, today + timedelta(days=14))).status_code == 200
    far = await set_day(api, w, order, today + timedelta(days=15))
    assert far.status_code == 422 and code(far) == "day_too_far"
    await session.merge(Setting(key="order_expected_max_days", value=3))
    await session.commit()
    assert (await set_day(api, w, order, today + timedelta(days=3))).status_code == 200
    far = await set_day(api, w, order, today + timedelta(days=4))
    assert far.status_code == 422 and code(far) == "day_too_far"
    garbage = await api.patch(
        f"{STORE}/{order.id}/expected", json={"day": "soon"}, headers=w.shop.headers
    )
    assert garbage.status_code == 422
    missing = await api.patch(f"{STORE}/{order.id}/expected", json={}, headers=w.shop.headers)
    assert missing.status_code == 422
    # a refused day leaves the order and its history as they were
    order = await fresh(session, order)
    assert order.expected_on == today + timedelta(days=3)
    assert len(await events_of(session, order, "expected_changed")) == 3


async def test_only_a_confirmed_or_shipped_order_has_its_day_set(api, session, world):
    w = world
    day = tunis_today() + timedelta(days=2)
    for steps in (
        (),
        ("confirmed", "cancelled"),
        ("confirmed", "shipped", "delivered"),
        ("confirmed", "shipped", "returned"),
    ):
        order = await place(session, w, steps=steps)
        r = await set_day(api, w, order, day)
        assert r.status_code == 409, steps
        assert code(r) == "order_state_invalid"
        assert r.json()["error"]["status"] == (steps[-1] if steps else "pending_confirmation")
        assert await events_of(session, order, "expected_changed") == []
        assert await told(session, w.buyer_id, "order.expected_changed") == []
    shipped = await place(session, w, steps=("confirmed", "shipped"))
    assert (await set_day(api, w, shipped, day)).status_code == 200


async def test_only_the_store_of_the_order_sets_its_day(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    before = (await fresh(session, order)).expected_on
    day = tunis_today() + timedelta(days=2)
    r = await set_day(api, w, order, day, headers=w.buyer_headers)  # the buyer is not the store
    assert r.status_code in (403, 404)
    anonymous = await api.patch(f"{STORE}/{order.id}/expected", json={"day": day.isoformat()})
    assert anonymous.status_code == 401
    missing = await api.patch(
        f"{STORE}/00000000-0000-0000-0000-000000000000/expected",
        json={"day": day.isoformat()},
        headers=w.shop.headers,
    )
    assert missing.status_code == 404 and code(missing) == "not_found"
    assert (await fresh(session, order)).expected_on == before
    assert await events_of(session, order, "expected_changed") == []


# ---------- the notice ----------


def test_the_notice_has_its_own_sentence_in_three_languages():
    group = group_by_code("buyer", "orders")
    assert "order.expected_changed" in group.kinds
    texts = group.sentences("order.expected_changed")
    assert texts is not group.text and texts != group.text  # "moved to a new step" would be untrue
    for language in ("fr", "ar", "en"):
        assert sentence(texts, language).strip()
    assert group_by_code("store", "orders") is not None
    assert "order.expected_changed" not in group_by_code("store", "orders").kinds
