"""A store's "Quatre réponses" (DSH-4, `GET /me/store/analysis`): where it loses money (parcels that
came back, by governorate and reason), what sells (people who saw a product to orders, under 5
people hidden), is it as pictured (only the answers that are shown), is its carrier reliable, and
the orders day by day and hour by hour against the period before. Numbers only: no buyer, no phone,
no address, no trust score; a store reads only its own figures."""

from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, update

from app.core.tz import TUNIS, tunis_today
from app.models.commerce import Order, OrderEvent, OrderLine
from app.models.community import Reaction
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from tests.db.catalogue_factory import make_product
from tests.db.store_analysis_world import (
    ANALYSIS,
    buyer,
    carrier_order,
    code,
    finished_order,
    get_json,
    open_store,
    people_keys,
    relax_limits,
    views,
)

pytestmark = pytest.mark.integration

DAY = timedelta(days=1)


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def other_shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Autre boutique")


@pytest.fixture
async def shopper(session, signup):
    _, user_id = await buyer(session, signup)
    return user_id


@pytest.fixture
async def robe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Robe lin beige")


@pytest.fixture
async def jupe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Jupe plissée")


async def came_back(session, order: Order, note: str | None) -> Order:
    """The store's word on a returned parcel (the note of the move)."""
    session.add(OrderEvent(order_id=order.id, status=order.status, note=note))
    await session.commit()
    return order


def at(day: date, hour: int, minute: int = 30) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=TUNIS)


# ---------- the gate and the period ----------


async def test_only_the_verified_store_owner_reads_its_analysis(api, session, signup, shop):
    headers, _ = await signup("22900022")
    r = await api.get(ANALYSIS, headers=headers)
    assert r.status_code == 404 and code(r) == "no_store"
    assert (await api.get(ANALYSIS)).status_code == 401
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == shop.profile.id)
        .values(ended_at=func.now())
    )
    await session.commit()
    r = await api.get(ANALYSIS, headers=shop.headers)
    assert r.status_code == 403 and code(r) == "store_not_verified"


async def test_the_period_is_one_the_setting_offers(api, shop):
    for days in (0, 400):
        r = await api.get(ANALYSIS, params={"days": days}, headers=shop.headers)
        assert r.status_code == 422, (days, r.text)
    r = await api.get(ANALYSIS, params={"days": 14}, headers=shop.headers)
    assert r.status_code == 422 and code(r) == "invalid_period"
    assert r.json()["error"]["periods"] == [7, 30, 90]
    for days in (7, 30, 90):
        out = await get_json(api, ANALYSIS, shop.headers, days=days)
        assert out["days"] == days and len(out["per_day"]) == days
    assert (await get_json(api, ANALYSIS, shop.headers))["days"] == 30


async def test_a_store_with_nothing_yet_has_empty_answers(api, shop):
    out = await get_json(api, ANALYSIS, shop.headers)
    assert out["losses"] == {
        "sent": 0,
        "returned": 0,
        "fees_lost": "0.000",
        "currency": "TND",
        "by_governorate": [],
        "reasons": [],
        "call_rule_on": [],
    }
    assert out["sells"] == [] and out["carriers"] == []
    assert out["pictured"] == {"yes": 0, "no": 0, "products": []}
    assert [h["hour"] for h in out["hours"]] == list(range(24))
    assert all(h["orders"] == 0 for h in out["hours"])
    assert all(d["orders"] == 0 and d["previous"] == 0 for d in out["per_day"])


async def test_the_answers_name_no_buyer_and_show_no_score(api, session, shop, shopper, robe):
    await carrier_order(session, shop, shopper, status="returned", fee=Decimal("7.000"))
    await finished_order(session, shop, shopper, robe, as_pictured=True, shown=True)
    await views(session, robe, people_keys(6), opened=2)
    text = (await api.get(ANALYSIS, headers=shop.headers)).text.lower()
    for word in ("phone", "address", "score", "trust", "buyer", "viewer", "scammer", "fraud"):
        assert word not in text, word


# ---------- 1. where do I lose money ----------


async def test_parcels_that_came_back_cost_their_delivery_fee(
    api, session, shop, other_shop, shopper
):
    fee = Decimal("7.000")
    for _ in range(3):
        await carrier_order(session, shop, shopper, fee=fee)
    unreachable = await carrier_order(session, shop, shopper, status="returned", fee=fee)
    await came_back(session, unreachable, "reason: unreachable")
    await carrier_order(
        session, shop, shopper, status="refused", governorate="gabes", fee=Decimal("9.000")
    )
    await carrier_order(session, shop, shopper, governorate="gabes", fee=Decimal("9.000"))
    damaged = await carrier_order(
        session, shop, shopper, status="returned", governorate="sfax", fee=Decimal("8.000")
    )
    await came_back(session, damaged, "colis abîmé à l'arrivée")
    await carrier_order(session, shop, shopper, status="returned", governorate="sfax")
    # not counted: too old for 30 days, a pickup, another store's parcel
    await carrier_order(session, shop, shopper, status="returned", ago=40 * DAY, fee=fee)
    await carrier_order(session, shop, shopper, mode="pickup", source="market", governorate=None)
    await carrier_order(session, other_shop, shopper, status="returned", fee=fee)
    # a parcel still on its way was sent
    await carrier_order(session, shop, shopper, status="shipped")

    losses = (await get_json(api, ANALYSIS, shop.headers))["losses"]
    assert losses["sent"] == 9 and losses["returned"] == 4
    assert losses["fees_lost"] == "24.000" and losses["currency"] == "TND"
    # most returned first, then the most sent
    assert [(g["code"], g["sent"], g["returned"]) for g in losses["by_governorate"]] == [
        ("sfax", 2, 2),
        ("tunis", 5, 1),
        ("gabes", 2, 1),
    ]
    assert losses["by_governorate"][0]["name"]["fr"] == "Sfax"
    assert set(losses["by_governorate"][0]["name"]) == {"fr", "ar", "en"}
    # why: a code said, "refused at the door" for a refused parcel, any other word is "other";
    # a returned parcel with no word has no reason
    assert {r["code"]: r["n"] for r in losses["reasons"]} == {
        "unreachable": 1,
        "refused_at_door": 1,
        "other": 1,
    }
    longer = (await get_json(api, ANALYSIS, shop.headers, days=90))["losses"]
    assert longer["sent"] == 10 and longer["returned"] == 5  # the old one is inside 90 days
    assert longer["fees_lost"] == "31.000"


async def test_the_last_word_on_a_parcel_is_its_reason_and_the_codes_come_from_the_setting(
    api, session, shop, shopper
):
    order = await carrier_order(session, shop, shopper, status="returned", fee=Decimal("7.000"))
    await came_back(session, order, "reason: wrong_address")
    await came_back(session, order, "Reason: Changed_Mind")  # the last one wins, any case
    other = await carrier_order(session, shop, shopper, status="returned", fee=Decimal("7.000"))
    await came_back(session, other, "damaged")  # a bare code
    reasons = (await get_json(api, ANALYSIS, shop.headers))["losses"]["reasons"]
    assert {r["code"]: r["n"] for r in reasons} == {"changed_mind": 1, "damaged": 1}


async def test_the_rule_call_before_shipping_is_told_with_its_governorates(api, session, shop):
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == shop.profile.id)
        .values(rules={"call_before": ["gabes"], "message_on_ship": True})
    )
    await session.commit()
    losses = (await get_json(api, ANALYSIS, shop.headers))["losses"]
    assert losses["call_rule_on"] == ["gabes"]


# ---------- 4. is my carrier reliable ----------


async def test_a_carrier_s_figures_are_the_store_s_own_parcels(api, session, shop, shopper):
    now = datetime.now(UTC)
    for days_in_transit in (2, 3, 4):
        await carrier_order(
            session,
            shop,
            shopper,
            shipped_at=now - 10 * DAY,
            delivered_at=now - (10 - days_in_transit) * DAY,
        )
    await carrier_order(session, shop, shopper, status="returned")
    await carrier_order(session, shop, shopper, status="shipped", carrier="intigo")
    await carrier_order(
        session, shop, shopper, carrier=None
    )  # the store's own delivery: no company
    by_code = {c["code"]: c for c in (await get_json(api, ANALYSIS, shop.headers))["carriers"]}
    assert set(by_code) == {"aramex", "intigo"}
    assert by_code["aramex"]["name"] == "Aramex"
    assert by_code["aramex"]["parcels"] == 4 and by_code["aramex"]["returned"] == 1
    assert by_code["aramex"]["days_median"] == 3.0
    assert by_code["intigo"]["parcels"] == 1 and by_code["intigo"]["days_median"] is None
    assert [c["code"] for c in (await get_json(api, ANALYSIS, shop.headers))["carriers"]] == [
        "aramex",
        "intigo",
    ]


# ---------- 2. what sells ----------


async def test_what_sells_is_orders_per_100_people_who_saw_it(
    api, session, signup, shop, other_shop, shopper, robe, jupe
):
    await views(session, robe, people_keys(6), opened=3)
    await views(session, robe, people_keys(2), ago=40 * DAY)  # before the period
    await views(session, jupe, people_keys(3), opened=1)  # under five
    theirs = await make_product(session, other_shop.profile.id, other_shop.user_id, name="Sac")
    await views(session, theirs, people_keys(8))
    await finished_order(session, shop, shopper, robe)
    await finished_order(session, shop, shopper, robe)
    await finished_order(session, shop, shopper, robe, status="cancelled")  # never an order
    await finished_order(session, shop, shopper, robe, status="declined")
    await finished_order(session, shop, shopper, jupe)
    for _ in range(2):
        _, fan = await buyer(session, signup)
        session.add(Reaction(user_id=fan, target_type="product", target_id=robe.id, kind="save"))
    _, old_fan = await buyer(session, signup)
    session.add(
        Reaction(
            user_id=old_fan,
            target_type="product",
            target_id=robe.id,
            kind="save",
            created_at=datetime.now(UTC) - 40 * DAY,
        )
    )
    await session.commit()

    sells = (await get_json(api, ANALYSIS, shop.headers))["sells"]
    assert [r["name"] for r in sells] == ["Robe lin beige", "Jupe plissée"]  # most orders first
    robe_row, jupe_row = sells
    assert robe_row["product_id"] == str(robe.id) and robe_row["under_five"] is False
    assert (robe_row["views"], robe_row["opens"], robe_row["saves"]) == (6, 3, 2)
    assert robe_row["orders"] == 2 and robe_row["rate"] == 33.3
    # three people saw the skirt: no number for them, and no rate
    assert jupe_row["under_five"] is True
    assert jupe_row["views"] is None and jupe_row["opens"] is None and jupe_row["rate"] is None
    assert jupe_row["orders"] == 1 and jupe_row["saves"] == 0
    # a longer period counts the older views
    longer = (await get_json(api, ANALYSIS, shop.headers, days=90))["sells"]
    assert longer[0]["views"] == 8


async def test_a_product_nobody_saw_has_no_rate_and_a_quiet_one_is_not_listed(
    api, session, shop, shopper, robe, jupe
):
    await finished_order(session, shop, shopper, robe)
    sells = (await get_json(api, ANALYSIS, shop.headers))["sells"]
    assert [r["name"] for r in sells] == ["Robe lin beige"]  # the skirt: nothing at all
    assert sells[0]["views"] == 0 and sells[0]["rate"] is None and sells[0]["under_five"] is False
    assert sells[0]["orders"] == 1


async def test_an_order_with_two_lines_of_a_product_counts_once(api, session, shop, shopper, robe):
    order = await finished_order(session, shop, shopper, robe)
    session.add(
        OrderLine(
            order_id=order.id,
            product_id=robe.id,
            name=robe.name,
            unit_price=Decimal("89.000"),
            quantity=1,
            options={"size_clothes": "l"},
        )
    )
    await session.commit()
    await views(session, robe, people_keys(10))
    [row] = (await get_json(api, ANALYSIS, shop.headers))["sells"]
    assert row["orders"] == 1 and row["rate"] == 10.0


# ---------- 3. is it as pictured ----------


async def test_only_the_answers_that_are_shown_count_as_pictured(
    api, session, shop, shopper, robe, jupe
):
    await finished_order(session, shop, shopper, robe, as_pictured=True, shown=True)
    both = await finished_order(session, shop, shopper, robe, as_pictured=False, shown=True)
    session.add(
        OrderLine(
            order_id=both.id,
            product_id=jupe.id,
            name=jupe.name,
            unit_price=Decimal("59.000"),
            quantity=1,
        )
    )
    await session.commit()
    await finished_order(session, shop, shopper, None, as_pictured=False, shown=True)  # no lines
    # not counted: the other side has not answered yet, and an answer shown long ago
    await finished_order(session, shop, shopper, jupe, as_pictured=True, shown=False)
    await finished_order(
        session, shop, shopper, robe, as_pictured=True, shown=True, received_ago=40 * DAY
    )

    pictured = (await get_json(api, ANALYSIS, shop.headers))["pictured"]
    assert (pictured["yes"], pictured["no"]) == (1, 2)
    assert [(p["name"], p["yes"], p["no"]) for p in pictured["products"]] == [
        ("Robe lin beige", 1, 1),
        ("Jupe plissée", 0, 1),
    ]
    longer = (await get_json(api, ANALYSIS, shop.headers, days=90))["pictured"]
    assert (longer["yes"], longer["no"]) == (2, 2)


# ---------- orders day by day and hour by hour ----------


async def test_orders_by_day_and_hour_against_the_period_before(api, session, shop, shopper, robe):
    today = tunis_today()
    for day, hour in (
        (today, 22),
        (today, 22),
        (today, 9),
        (today - DAY, 14),
        (today - 7 * DAY, 22),  # the same day of the period before
        (today - 20 * DAY, 11),  # before the week, inside the month
        (today - 40 * DAY, 11),  # the month before
    ):
        await finished_order(session, shop, shopper, robe, created_at=at(day, hour))
    await finished_order(session, shop, shopper, robe, created_at=at(today, 10), status="cancelled")

    out = await get_json(api, ANALYSIS, shop.headers, days=7)
    per_day = out["per_day"]
    assert [d["day"] for d in per_day] == [
        (today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)
    ]
    assert (per_day[-1]["orders"], per_day[-1]["previous"]) == (3, 1)
    assert (per_day[-2]["orders"], per_day[-2]["previous"]) == (1, 0)
    assert sum(d["orders"] for d in per_day) == 4
    hours = {h["hour"]: h["orders"] for h in out["hours"]}
    assert hours[22] == 2 and hours[9] == 1 and hours[14] == 1 and sum(hours.values()) == 4
    month = await get_json(api, ANALYSIS, shop.headers, days=30)
    assert (
        sum(d["orders"] for d in month["per_day"]) == 6
    )  # the ones a week and 20 days before are in it
    assert sum(d["previous"] for d in month["per_day"]) == 1  # 40 days ago is in the month before


async def test_a_store_reads_only_its_own_orders_and_views(
    api, session, shop, other_shop, shopper, robe
):
    theirs = await make_product(session, other_shop.profile.id, other_shop.user_id, name="Sac")
    await finished_order(session, other_shop, shopper, theirs, as_pictured=True, shown=True)
    await carrier_order(session, other_shop, shopper, status="returned", fee=Decimal("7.000"))
    await views(session, theirs, people_keys(9))
    out = await get_json(api, ANALYSIS, shop.headers)
    assert out["sells"] == [] and out["carriers"] == [] and out["pictured"]["yes"] == 0
    assert out["losses"]["sent"] == 0 and sum(h["orders"] for h in out["hours"]) == 0
    mine = await get_json(api, ANALYSIS, other_shop.headers)
    assert mine["losses"]["returned"] == 1 and mine["sells"][0]["views"] == 9
