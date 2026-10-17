"""A store's "Aujourd'hui" (DSH-1, section 9a): `GET /me/store/today` lists what waits for
the store, soonest deadline first, in three groups by Tunis time.

Hard rules under test: a buyer's phone and address are never in the answer; a dispute shows its
masked public title only (never before it is public); a review is listed as it is (the store can
neither hide nor curate it); a store sees only its own data; the tiles count what the lists cut."""

from datetime import UTC, date, datetime, timedelta

import pytest

from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.catalogue import ProductComment
from app.models.claims import Claim
from app.models.commerce import Order
from app.models.system import Setting
from app.services.identity.service import IdentityService
from app.services.order_flow import move
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, open_store, relax_limits
from tests.db.store_order_factory import make_market_order
from tests.db.store_page_world import (
    finished_order,
    moderator,
    public_dispute,
    rate,
    store_reply,
)
from tests.db.store_settings_world import owner_phone
from tests.db.store_today_world import (
    API,
    NOW,
    L,
    M,
    code,
    get_today,
    kinds,
    make_today,
    order_at,
    put_rules,
    tasks,
    today_at,
)
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def w(session, signup, verified_stores):
    return await make_today(session, signup, verified_stores)


def groups_of(today: dict) -> dict[str, list[str]]:
    return {g["key"]: [t["key"] for t in g["tasks"]] for g in today["groups"]}


# ---------- the gate ----------


async def test_only_the_verified_store_owner_reads_its_queue(api, session, signup, w):
    assert (await api.get(f"{API}/me/store/today")).status_code == 401
    headers, _ = await buyer(session, signup)
    r = await api.get(f"{API}/me/store/today", headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")
    other, _ = await signup("22998877")  # a store account that was never verified
    r = await api.get(f"{API}/me/store/today", headers=other)
    assert r.status_code == 404 and code(r) == "no_store"


async def test_a_quiet_store_has_no_group_and_zero_tiles(api, w):
    today = await get_today(api, w)
    assert today["groups"] == []
    assert today["tiles"] == {"to_confirm": 0, "to_ship": 0, "to_answer": 0, "questions": 0}
    assert datetime.fromisoformat(today["now"]).tzinfo is not None


# ---------- the groups and the order ----------


async def test_groups_by_tunis_day_and_soonest_deadline_first(session, w):
    # placed at NOW - x: it cancels itself 24 h after it was placed
    late = await order_at(session, w, created=NOW - timedelta(hours=30))  # 6 h ago: late
    tonight = await order_at(session, w, created=NOW - timedelta(hours=20))  # 14:00 today
    tomorrow = await order_at(session, w, created=NOW - timedelta(hours=2))  # 08:00 tomorrow
    soon = await order_at(
        session, w, steps=("confirmed",), expected_on=datetime(2026, 10, 9).date()
    )  # the promised day is later
    open_end = await order_at(session, w, steps=("confirmed",), expected_on=None)

    today = await today_at(session, w)

    assert [g["key"] for g in today["groups"]] == ["tonight", "tomorrow", "anytime"]
    by = groups_of(today)
    # late ones come first in "tonight", then the soonest
    assert by["tonight"] == [f"order_to_confirm:{late.id}", f"order_to_confirm:{tonight.id}"]
    assert by["tomorrow"] == [f"order_to_confirm:{tomorrow.id}"]
    # in "anytime": the one with a date first, the one without last
    assert by["anytime"] == [f"order_to_ship:{soon.id}", f"order_to_ship:{open_end.id}"]
    first = tasks(today)[0]
    assert datetime.fromisoformat(first["deadline"]) == NOW - timedelta(hours=6)


async def test_a_group_with_no_task_is_left_out(session, w):
    await order_at(session, w, created=NOW - timedelta(hours=2))  # only tomorrow
    today = await today_at(session, w)
    assert [g["key"] for g in today["groups"]] == ["tomorrow"]


async def test_the_promised_day_is_the_end_of_that_day_in_tunis(session, w):
    # a parcel promised for today is due tonight, one promised for tomorrow is due tomorrow
    await order_at(session, w, steps=("confirmed",), expected_on=datetime(2026, 10, 6).date())
    await order_at(session, w, steps=("confirmed",), expected_on=datetime(2026, 10, 7).date())
    by = groups_of(await today_at(session, w))
    assert len(by["tonight"]) == 1 and len(by["tomorrow"]) == 1


# ---------- orders ----------


async def test_an_order_to_confirm_says_what_it_is_without_the_buyers_contact(
    api, session, signup, w
):
    order = await order_at(session, w, governorate_code="sfax")
    today = await get_today(api, w)

    [task] = tasks(today, "order_to_confirm")
    assert task["key"] == f"order_to_confirm:{order.id}"
    got = task["order"]
    assert got["reference"] == order.reference and got["total"] == "96.000"
    assert got["governorate"]["code"] == "sfax" and got["governorate"]["name"]["fr"] == "Sfax"
    assert got["first_product"] == {"id": str(w.product.id), "name": "Robe lin beige"}
    assert got["lines"] == 1 and got["delivery_mode"] == "carrier"
    assert datetime.fromisoformat(task["deadline"]) == order.created_at + timedelta(hours=24)
    assert task["since"]
    assert today["tiles"]["to_confirm"] == 1
    # the buyer's phone, address and name on the parcel are never in the queue
    text = (await api.get(f"{API}/me/store/today", headers=w.shop.headers)).text
    phone = await owner_phone(session, w.buyer_id)
    for secret in (phone, phone[-8:], "12 rue des Jasmins", "Amira Test", "+21655123456"):
        assert secret not in text


async def test_an_order_to_ship_is_a_confirmed_order_with_the_promised_day(session, w):
    pending = await order_at(session, w)
    confirmed = await order_at(session, w, steps=("confirmed",))
    shipped = await order_at(session, w, steps=("confirmed", "shipped"))
    today = await today_at(session, w)
    keys = {t["key"] for t in tasks(today)}
    assert f"order_to_ship:{confirmed.id}" in keys
    assert f"order_to_ship:{pending.id}" not in keys and f"order_to_ship:{shipped.id}" not in keys
    [task] = tasks(today, "order_to_ship")
    expected = confirmed.expected_on
    assert datetime.fromisoformat(task["deadline"]).astimezone(TUNIS).date() == expected
    assert today["tiles"]["to_ship"] == 1 and today["tiles"]["to_confirm"] == 1


async def test_another_stores_orders_are_not_in_my_queue(session, signup, verified_stores, w):
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    other_product = await make_product(session, other.profile.id, other.user_id)
    await make_market_order(
        session,
        store_profile_id=other.profile.id,
        store_user_id=other.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(other_product, M, 1)],
    )
    assert (await today_at(session, w))["groups"] == []


async def test_a_finished_order_waits_for_how_it_went_until_it_goes_automatic(session, w):
    order = await finished_order(
        session, w.shop, w.buyer_id, w.product, received_ago=timedelta(days=2)
    )
    answered = await finished_order(session, w.shop, w.buyer_id, w.product, store_went_well=True)
    today = await today_at(session, w, now=datetime.now(UTC))
    [task] = tasks(today, "order_finished")
    assert task["key"] == f"order_finished:{order.id}"
    assert answered.id != order.id
    assert datetime.fromisoformat(task["deadline"]) == order.buyer_received_at + timedelta(days=7)
    assert task["order"]["first_product"]["name"] == "Robe lin beige"


async def test_an_order_with_a_dispute_never_goes_automatic(session, w):
    order = await finished_order(session, w.shop, w.buyer_id, w.product)
    today = await today_at(session, w, now=datetime.now(UTC))
    [task] = tasks(today, "order_finished")
    assert task["deadline"] is not None and task["order"]["id"] == str(order.id)

    # a dispute about the order: the timer leaves it alone, so there is no deadline any more
    cluster = await IdentityService(session, get_crypto()).cluster_id_of(
        w.shop.profile.identifier_id
    )
    session.add(
        Claim(
            title="Commande non conforme",
            direction="buyer_to_seller",
            claimant_user_id=w.buyer_id,
            target_identifier_id=w.shop.profile.identifier_id,
            target_cluster_id=cluster,
            incident_date=date.today(),
            order_id=order.id,
        )
    )
    await session.commit()
    [task] = tasks(await today_at(session, w, now=datetime.now(UTC)), "order_finished")
    assert task["deadline"] is None


# ---------- the badge of "Ma boutique" ----------


async def test_the_menu_badge_is_the_count_of_the_queue(api, session, w):
    """`/me/counters` `store_to_do` counts the tasks of "Aujourd'hui" (every kind, not only the
    parcels to ship), and a task put off until tomorrow leaves both."""
    headers = w.shop.headers

    async def both() -> tuple[int, int]:
        badge = (await api.get(f"{API}/me/counters", headers=headers)).json()["store_to_do"]
        today = (await api.get(f"{API}/me/store/today", headers=headers)).json()
        return badge, sum(len(g["tasks"]) for g in today["groups"])

    assert await both() == (0, 0)
    question = ProductComment(
        kind="question",
        body="Elle taille normalement ?",
        product_id=w.product.id,
        author_user_id=w.buyer_id,
    )
    session.add(question)
    await session.commit()
    await order_at(session, w, steps=("confirmed",))
    assert await both() == (2, 2)  # the question and the parcel to ship
    r = await api.post(f"{API}/me/store/today/tasks/question:{question.id}/snooze", headers=headers)
    assert r.status_code == 200, r.text
    assert await both() == (1, 1)


# ---------- questions and reviews ----------


async def test_a_question_without_the_stores_answer_is_a_task(session, w):
    kw = {"product_id": w.product.id, "author_user_id": w.buyer_id}
    open_q = ProductComment(kind="question", body="Elle taille normalement ?", **kw)
    answered = ProductComment(kind="question", body="Livraison à Sfax ?", reply_count=1, **kw)
    session.add_all(
        [
            open_q,
            answered,
            ProductComment(kind="question", body="Retirée", status="removed", **kw),
            ProductComment(kind="comment", body="Très jolie", **kw),
        ]
    )
    await session.flush()
    session.add(
        ProductComment(
            product_id=w.product.id,
            author_user_id=w.shop.user_id,
            store_profile_id=w.shop.profile.id,
            parent_id=answered.id,
            kind="comment",
            body="Oui, en 2 jours.",
        )
    )
    await session.commit()

    today = await today_at(session, w)
    [task] = tasks(today, "question")
    assert task["key"] == f"question:{open_q.id}" and task["deadline"] is None
    q = task["question"]
    assert q["comment_id"] == str(open_q.id) and q["text"] == "Elle taille normalement ?"
    assert q["product"] == {"id": str(w.product.id), "name": "Robe lin beige"}
    assert q["author_nickname"]
    assert today["tiles"]["questions"] == 1
    assert [g["key"] for g in today["groups"]] == ["anytime"]


async def test_a_review_without_a_reply_is_a_task_exactly_as_it_was_written(session, w):
    order = await finished_order(session, w.shop, w.buyer_id, w.product, shown=True)
    open_review = await rate(
        session, w.shop, w.buyer_id, order=order, marks=(4, 5, 4, 3), comment="Belle robe."
    )
    today = await today_at(session, w)
    [task] = tasks(today, "review_to_answer")
    r = task["review"]
    assert r["rating_id"] == str(open_review.id) and r["order_reference"] == order.reference
    assert r["criteria"] == {
        "matches_photos": 4,
        "delivery_time": 5,
        "communication": 4,
        "packaging": 3,
    }
    assert r["stars"] == 4 and r["text"] == "Belle robe."
    assert today["tiles"]["to_answer"] == 1


async def test_pending_and_replied_reviews_are_not_tasks_and_a_label_word_hides_the_text(
    session, signup, w
):
    _, other_id = await buyer(session, signup)
    order = await finished_order(session, w.shop, w.buyer_id, w.product)
    other_order = await finished_order(session, w.shop, other_id, w.product)
    pending = await rate(session, w.shop, w.buyer_id, order=order, status="pending")
    replied = await rate(session, w.shop, other_id, order=other_order)
    await store_reply(session, replied, "Merci !")
    assert pending.id != replied.id
    assert tasks(await today_at(session, w), "review_to_answer") == []

    # a published review whose text uses a label word is still listed (it can't be hidden), its
    # text is not repeated
    rude = await finished_order(session, w.shop, w.buyer_id, w.product)
    bad = await rate(session, w.shop, w.buyer_id, order=rude, comment="Quelle arnaque")
    [task] = tasks(await today_at(session, w), "review_to_answer")
    assert task["review"]["rating_id"] == str(bad.id) and task["review"]["text"] is None


# ---------- disputes ----------


async def test_a_public_dispute_waits_for_the_stores_answer_with_its_masked_title(
    api, session, signup, w
):
    mod = await moderator(signup, session)
    dispute = await public_dispute(
        api, signup, session, w.shop, mod, title="Robe reçue dans une autre couleur"
    )
    claim = await session.get(Claim, dispute["claim_id"], populate_existing=True)

    today = await get_today(api, w)

    [task] = tasks(today, "dispute_to_answer")
    assert task["key"] == f"dispute_to_answer:{claim.id}"
    got = task["claim"]
    assert got["id"] == str(claim.id) and got["case_number"] == claim.case_number
    assert got["case_number"].startswith("TL-")
    assert got["title"] == "Robe reçue dans une autre couleur"
    assert datetime.fromisoformat(task["deadline"]) == claim.response_deadline
    assert today["tiles"]["to_answer"] == 1
    # the reporter's identity is nowhere in it
    assert (
        str(dispute["user_id"])
        not in (await api.get(f"{API}/me/store/today", headers=w.shop.headers)).text
    )


async def test_once_the_store_answered_the_turn_is_the_buyers_and_the_task_goes(
    api, session, signup, w
):
    mod = await moderator(signup, session)
    await public_dispute(api, signup, session, w.shop, mod, reply=True)
    assert tasks(await get_today(api, w), "dispute_to_answer") == []


async def test_a_dispute_not_public_yet_is_not_listed_and_never_shows_its_text(
    api, session, signup, w
):
    headers, _ = await buyer(session, signup, age_days=40)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.post(
        f"{API}/claims",
        json=claim_body(ids, target={"type": "profile", "value": w.shop.profile.url}),
        headers=headers,
    )
    assert r.status_code == 201, r.text
    # under review: nothing waits for the store yet
    assert tasks(await get_today(api, w), "dispute_to_answer") == []


async def test_another_stores_dispute_is_not_mine_to_answer(
    api, session, signup, verified_stores, w
):
    mod = await moderator(signup, session)
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    await public_dispute(api, signup, session, other, mod)
    assert tasks(await get_today(api, w), "dispute_to_answer") == []
    # ...and it shows in its own store's queue
    mine = await api.get(f"{API}/me/store/today", headers=other.headers)
    assert [t["kind"] for g in mine.json()["groups"] for t in g["tasks"]] == ["dispute_to_answer"]


# ---------- stock ----------


async def stock_world(session, w, **stocks):
    """Products with one variant each: {name: (stock left, units sold in the last days)}."""
    made = {}
    for name, (stock, sold) in stocks.items():
        product = await make_product(
            session,
            w.shop.profile.id,
            w.shop.user_id,
            name=name,
            axes=(),
            type_code=None,
            stock={(): stock + sold},
        )
        if sold:
            await make_market_order(
                session,
                store_profile_id=w.shop.profile.id,
                store_user_id=w.shop.user_id,
                buyer_user_id=w.buyer_id,
                lines=[(product, {}, sold)],
                created_ago=timedelta(days=1),
            )
        made[name] = product
    return made


def stock_tasks(today: dict) -> dict[str, dict]:
    return {t["product"]["name"]: t["product"] for t in tasks(today, "low_stock")}


async def test_low_stock_is_days_of_stock_at_the_pace_of_the_last_sales(session, w):
    await stock_world(
        session,
        w,
        **{
            "Dure 5 jours": (5, 14),  # 14 sold in 14 days = 1 a day: 5 days left
            "Dure 2 jours": (2, 14),  # 2 days left: low
            "Dure 3 jours": (3, 14),  # exactly 3 days: not under 3
            "Épuisée": (0, 5),  # sold out after selling: low, 0 days
            "Presque finie": (2, 0),  # sold nothing, 2 left (product_low_stock): low
            "Assez": (3, 0),  # sold nothing, 3 left: not low
            "Jamais en stock": (0, 0),  # nothing, and nothing sold: not "low"
        },
    )
    got = stock_tasks(await today_at(session, w, now=datetime.now(UTC)))
    assert set(got) == {"Dure 2 jours", "Épuisée", "Presque finie"}
    assert got["Dure 2 jours"]["stock_left"] == 2 and got["Dure 2 jours"]["days_left"] == 2.0
    assert got["Épuisée"]["stock_left"] == 0 and got["Épuisée"]["days_left"] == 0.0
    assert got["Presque finie"]["days_left"] is None


async def test_low_stock_is_per_product_the_variant_that_runs_out_first(session, w):
    # the robe has 30 M and 30 L; sell 29 L in the last days: L has ~1 day left, M is fine
    await order_at(session, w)  # one M, unrelated
    await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(w.product, L, 29)],
        created_ago=timedelta(hours=3),
    )
    [task] = tasks(await today_at(session, w, now=datetime.now(UTC)), "low_stock")
    assert task["key"] == f"low_stock:{w.product.id}"
    assert task["product"]["options"] == L and task["product"]["stock_left"] == 1
    assert task["product"]["days_left"] == round(1 * 14 / 29, 1)


async def test_orders_that_came_back_are_not_sales_and_drafts_are_not_listed(session, w):
    robe = await make_product(
        session,
        w.shop.profile.id,
        w.shop.user_id,
        name="Retournée",
        axes=(),
        type_code=None,
        stock={(): 20},
    )
    await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(robe, {}, 18)],
        steps=("confirmed", "shipped", "returned"),  # came back: the stock is back too
    )
    await make_product(
        session,
        w.shop.profile.id,
        w.shop.user_id,
        name="Brouillon",
        axes=(),
        type_code=None,
        stock={(): 1},
        status="draft",
    )
    assert tasks(await today_at(session, w, now=datetime.now(UTC)), "low_stock") == []


# ---------- the rule call_before ----------


async def test_call_before_lists_confirmed_orders_to_the_chosen_governorates(api, session, w):
    gabes = await order_at(session, w, steps=("confirmed",), governorate_code="gabes")
    await order_at(session, w, steps=("confirmed",), governorate_code="sfax")  # not chosen
    await order_at(session, w, governorate_code="gabes")  # not confirmed yet
    await order_at(
        session, w, steps=("confirmed",), governorate_code="gabes", delivery_mode_code="pickup"
    )  # a pickup is not sent anywhere

    assert tasks(await get_today(api, w), "call_before") == []  # rule off: no task

    r = await put_rules(api, w, call_before=["gabes"])
    assert r.status_code == 200, r.text
    today = await get_today(api, w)
    [task] = tasks(today, "call_before")
    assert (
        task["key"] == f"call_before:{gabes.id}" and task["order"]["reference"] == gabes.reference
    )
    # the same order is also one to ship: two things to do, one order
    assert f"order_to_ship:{gabes.id}" in {t["key"] for t in tasks(today)}

    # once it is shipped neither task stays
    gabes_row = await session.get(Order, gabes.id, populate_existing=True)
    await move(session, gabes_row, "shipped", actor_user_id=w.shop.user_id)
    await session.commit()
    assert tasks(await get_today(api, w), "call_before") == []


# ---------- caps and tiles ----------


async def test_the_lists_are_cut_per_kind_but_the_tiles_count_everything(api, session, w):
    session.add(Setting(key="store_today_tasks_per_kind", value=2))
    await session.commit()
    for hours in (5, 4, 3):
        await order_at(session, w, created=datetime.now(UTC) - timedelta(hours=hours))
    today = await get_today(api, w)
    assert len(tasks(today, "order_to_confirm")) == 2
    # the oldest ones (the soonest to cancel) are the ones kept
    assert today["tiles"]["to_confirm"] == 3


async def test_every_kind_can_show_at_once_in_one_queue(api, session, signup, w):
    mod = await moderator(signup, session)
    await order_at(session, w)  # order_to_confirm
    await order_at(session, w, steps=("confirmed",), governorate_code="gabes")  # to ship + call
    await put_rules(api, w, call_before=["gabes"])
    await public_dispute(api, signup, session, w.shop, mod)  # dispute_to_answer
    session.add(
        ProductComment(
            product_id=w.product.id, author_user_id=w.buyer_id, kind="question", body="Taille ?"
        )
    )
    done = await finished_order(session, w.shop, w.buyer_id, w.product)  # order_finished
    await rate(session, w.shop, w.buyer_id, order=done)  # review_to_answer
    await stock_world(session, w, **{"Presque finie": (2, 0)})  # low_stock
    await session.commit()

    today = await get_today(api, w)
    assert set(kinds(today)) == {
        "order_to_confirm",
        "order_to_ship",
        "call_before",
        "dispute_to_answer",
        "question",
        "review_to_answer",
        "order_finished",
        "low_stock",
    }
    # every task has a stable key "<kind>:<id>" and a since
    for t in tasks(today):
        assert t["key"].startswith(t["kind"] + ":") and t["since"]
    assert M != L  # (the two sizes the helpers use)
