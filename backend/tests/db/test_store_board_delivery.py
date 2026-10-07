"""The delivery board of a store (DLV-4): the companies it works with, the parcels on the way, the
parcels that come back, the money the carriers hold, and the two ticks (the carrier paid it back,
the parcel came back). Hard rules: no money passes through the site (the store only ticks), no
buyer phone or address in these answers, a store reads only its own parcels."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select, update

from app.models.catalogue import ProductVariant
from app.models.commerce import Order, OrderLine
from app.models.ownership import OwnershipPeriod
from app.models.system import AuditLog, Setting
from tests.db.catalogue_factory import make_product
from tests.db.store_board_world import (
    API,
    BOARD,
    buyer,
    carrier_order,
    code,
    get_board,
    open_store,
    relax_limits,
    remit,
)
from tests.db.store_order_factory import make_market_order

pytestmark = pytest.mark.integration

DAY = timedelta(days=1)


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def shopper(session, signup):
    _, user_id = await buyer(session, signup)
    return user_id


def carrier_of(board: dict, code_: str) -> dict:
    return next(c for c in board["carriers"] if c["code"] == code_)


# ---------- the gate ----------


async def test_a_buyer_account_has_no_delivery_board(api, signup):
    headers, _ = await signup("22900011")
    order_id = uuid.uuid4()
    for r in (
        await api.get(BOARD, headers=headers),
        await api.post(f"{API}/me/store/orders/{order_id}/remitted", headers=headers),
        await api.post(f"{API}/me/store/orders/{order_id}/came-back", headers=headers),
        await api.get(f"{API}/me/store/reputation", headers=headers),
    ):
        assert r.status_code == 404 and code(r) == "no_store", r.text
    assert (await api.get(BOARD)).status_code == 401


async def test_a_store_that_is_not_verified_any_more_has_no_board(api, session, shop, shopper):
    order = await carrier_order(session, shop, shopper)
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == shop.profile.id)
        .values(ended_at=func.now())
    )
    await session.commit()
    for r in (
        await api.get(BOARD, headers=shop.headers),
        await remit(api, shop.headers, order),
        await api.post(f"{API}/me/store/orders/{order.id}/came-back", headers=shop.headers),
        await api.get(f"{API}/me/store/reputation", headers=shop.headers),
    ):
        assert r.status_code == 403 and code(r) == "store_not_verified", r.text


async def test_a_parcel_of_another_store_is_not_found(api, session, signup, verified_stores, shop):
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    _, theirs = await buyer(session, signup)
    order = await carrier_order(session, other, theirs)
    r = await remit(api, shop.headers, order)
    assert r.status_code == 404 and code(r) == "not_found"
    r = await api.post(f"{API}/me/store/orders/{order.id}/came-back", headers=shop.headers)
    assert r.status_code == 404 and code(r) == "not_found"
    board = await get_board(api, shop.headers)  # and its board does not show it
    assert board["cash"]["orders"] == [] and board["carriers"] == []


# ---------- an empty board ----------


async def test_a_store_with_no_parcel_has_an_empty_board(api, shop):
    board = await get_board(api, shop.headers)
    assert board["carriers"] == [] and board["transit"] == [] and board["returns"] == []
    assert board["cash"] == {
        "waiting": "0.000",
        "waiting_over": "0.000",
        "paid_back_30_days": "0.000",
        "currency": "TND",
        "orders": [],
    }


# ---------- the money the carriers hold ----------


async def test_the_cash_is_what_delivered_parcels_paid_at_delivery_have_not_paid_back(
    api, session, shop, shopper
):
    late = await carrier_order(session, shop, shopper, total="120.500", ago=10 * DAY)
    recent = await carrier_order(session, shop, shopper, total="64.000", ago=3 * DAY)
    other = await carrier_order(
        session, shop, shopper, total="40.000", carrier="intigo", ago=1 * DAY
    )
    # not owed: paid in advance, not delivered, picked up at the shop, the store's own delivery,
    # already paid back
    await carrier_order(session, shop, shopper, payment="d17")
    await carrier_order(session, shop, shopper, status="shipped")
    await carrier_order(session, shop, shopper, mode="pickup", source="market", governorate=None)
    await carrier_order(session, shop, shopper, mode="own", source="market")
    await carrier_order(
        session, shop, shopper, remitted_at=datetime.now(UTC), remitted_amount=Decimal("50.000")
    )

    board = await get_board(api, shop.headers)
    cash = board["cash"]
    assert cash["waiting"] == "224.500" and cash["waiting_over"] == "120.500"
    assert cash["paid_back_30_days"] == "50.000" and cash["currency"] == "TND"
    # oldest first, what the buyer paid at the door, whole days
    assert [o["order_id"] for o in cash["orders"]] == [
        str(late.id),
        str(recent.id),
        str(other.id),
    ]
    first = cash["orders"][0]
    assert first["reference"] == late.reference and first["amount"] == "120.500"
    assert first["carrier"] == {"code": "aramex", "name": "Aramex"}
    assert (first["days"], cash["orders"][1]["days"]) == (10, 3)
    assert set(first) == {"order_id", "reference", "carrier", "amount", "delivered_at", "days"}
    # by carrier
    aramex = carrier_of(board, "aramex")
    assert aramex["delivered_unpaid"] == 2 and aramex["in_transit"] == 1
    assert aramex["cash_waiting"] == "184.500" and aramex["cash_waiting_over"] == "120.500"
    intigo = carrier_of(board, "intigo")
    assert intigo["delivered_unpaid"] == 1 and intigo["cash_waiting"] == "40.000"
    assert intigo["cash_waiting_over"] == "0.000" and intigo["in_transit"] == 0
    assert [c["name"] for c in board["carriers"]] == ["Aramex", "Intigo"]


async def test_a_parcel_with_no_company_typed_is_still_cash_waiting(api, session, shop, shopper):
    order = await carrier_order(session, shop, shopper, carrier=None, total="30.000")
    board = await get_board(api, shop.headers)
    assert board["cash"]["waiting"] == "30.000" and board["carriers"] == []
    [row] = board["cash"]["orders"]
    assert row["order_id"] == str(order.id) and row["carrier"] is None


async def test_the_late_threshold_is_a_setting(api, session, shop, shopper):
    await carrier_order(session, shop, shopper, total="50.000", ago=4 * DAY)
    assert (await get_board(api, shop.headers))["cash"]["waiting_over"] == "0.000"
    session.add(Setting(key="cash_waiting_days", value=3))
    await session.commit()
    assert (await get_board(api, shop.headers))["cash"]["waiting_over"] == "50.000"


async def test_the_cash_list_is_cut_at_the_setting(api, session, shop, shopper):
    session.add(Setting(key="cash_orders_max", value=2))
    await session.commit()
    for days in (5, 4, 3):
        await carrier_order(session, shop, shopper, total="10.000", ago=days * DAY)
    cash = (await get_board(api, shop.headers))["cash"]
    assert len(cash["orders"]) == 2 and cash["waiting"] == "30.000"  # the totals cover them all
    assert [o["days"] for o in cash["orders"]] == [5, 4]


async def test_no_buyer_phone_or_address_is_in_the_board(api, session, signup, shop):
    """The board is read over parcels with a delivery contact: nothing of it comes out."""
    _, user_id = await buyer(session, signup)
    product = await make_product(
        session, shop.profile.id, shop.user_id, stock={("beige", "m"): 5}, name="Robe lin beige"
    )
    await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=user_id,
        lines=[(product, {"colour": "beige", "size_clothes": "m"}, 1)],
        steps=("confirmed", "shipped"),
    )
    await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=user_id,
        lines=[(product, {"colour": "beige", "size_clothes": "m"}, 1)],
        steps=("confirmed", "shipped", "returned"),
    )
    r = await api.get(BOARD, headers=shop.headers)
    assert r.status_code == 200
    text = json.dumps(r.json())
    for secret in ("Jasmins", "Amira Test", "+21655123456", "Sonner", "phone", "address"):
        assert secret not in text
    assert len(r.json()["transit"]) == 1 and len(r.json()["returns"]) == 1


# ---------- "the carrier paid it back" ----------


async def test_the_store_ticks_a_parcel_and_the_cash_moves_from_waiting_to_paid_back(
    api, session, shop, shopper
):
    order = await carrier_order(session, shop, shopper, total="96.000", ago=9 * DAY)
    other = await carrier_order(session, shop, shopper, total="20.000", ago=2 * DAY)
    r = await remit(api, shop.headers, order)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["order_id"] == str(order.id) and body["reference"] == order.reference
    assert body["remitted_amount"] == "96.000" and body["currency"] == "TND"
    await session.refresh(order)
    assert order.remitted_at is not None and order.remitted_amount == Decimal("96.000")
    board = await get_board(api, shop.headers)
    assert board["cash"]["waiting"] == "20.000" and board["cash"]["waiting_over"] == "0.000"
    assert board["cash"]["paid_back_30_days"] == "96.000"
    assert [o["order_id"] for o in board["cash"]["orders"]] == [str(other.id)]
    aramex = carrier_of(board, "aramex")
    assert aramex["delivered_unpaid"] == 1 and aramex["cash_waiting"] == "20.000"
    # the tick is written to the audit log
    entry = await session.scalar(select(AuditLog).where(AuditLog.action == "store.order_remitted"))
    assert entry is not None and entry.target_id == str(order.id)
    assert entry.actor_id == shop.user_id


async def test_the_carrier_may_pay_back_less_than_the_buyer_paid(api, session, shop, shopper):
    order = await carrier_order(session, shop, shopper, total="96.000")
    r = await remit(api, shop.headers, order, "91.500")  # its own fee held back
    assert r.status_code == 200 and r.json()["remitted_amount"] == "91.500"
    assert (await get_board(api, shop.headers))["cash"]["paid_back_30_days"] == "91.500"


async def test_a_parcel_cannot_be_paid_back_for_more_than_the_buyer_paid(
    api, session, shop, shopper
):
    order = await carrier_order(session, shop, shopper, total="96.000")
    r = await remit(api, shop.headers, order, "96.001")
    assert r.status_code == 422 and code(r) == "invalid_amount"
    r = await remit(api, shop.headers, order, "-1.000")
    assert r.status_code == 422 and code(r) == "invalid_input"
    await session.refresh(order)
    assert order.remitted_at is None


async def test_a_parcel_is_paid_back_once(api, session, shop, shopper):
    order = await carrier_order(session, shop, shopper)
    assert (await remit(api, shop.headers, order)).status_code == 200
    r = await remit(api, shop.headers, order, "10.000")
    assert r.status_code == 409 and code(r) == "already_remitted"
    await session.refresh(order)
    assert order.remitted_amount == Decimal("96.000")  # the first amount stands


@pytest.mark.parametrize(
    "fields",
    [
        {"status": "shipped"},
        {"status": "returned"},
        {"payment": "d17"},
        {"mode": "pickup", "source": "market", "governorate": None},
        {"mode": "own", "source": "market"},
    ],
)
async def test_only_a_delivered_parcel_paid_at_delivery_and_carried_can_be_paid_back(
    api, session, shop, shopper, fields
):
    order = await carrier_order(session, shop, shopper, **fields)
    r = await remit(api, shop.headers, order)
    assert r.status_code == 409 and code(r) == "not_remittable"
    await session.refresh(order)
    assert order.remitted_at is None


# ---------- the parcels on their way ----------


async def test_the_parcels_on_their_way_are_listed_oldest_first_with_their_days(
    api, session, shop, shopper
):
    newer = await carrier_order(
        session, shop, shopper, status="shipped", ago=1 * DAY, governorate="sfax"
    )
    older = await carrier_order(
        session, shop, shopper, status="shipped", ago=6 * DAY, carrier=None, governorate="sousse"
    )
    await carrier_order(session, shop, shopper)  # delivered: not on its way
    board = await get_board(api, shop.headers)
    assert [t["order_id"] for t in board["transit"]] == [str(older.id), str(newer.id)]
    row = board["transit"][0]
    assert row["carrier"] is None and row["days"] == 6 and row["reference"] == older.reference
    assert row["governorate"]["code"] == "sousse" and row["governorate"]["name"]["fr"]
    assert board["transit"][1]["carrier"]["code"] == "aramex"
    assert board["transit"][1]["governorate"]["code"] == "sfax"
    assert carrier_of(board, "aramex")["in_transit"] == 1


# ---------- the parcels that come back ----------


async def test_a_returned_parcel_is_listed_until_it_came_back_then_for_a_while(
    api, session, shop, shopper
):
    waiting = await carrier_order(session, shop, shopper, status="returned", ago=5 * DAY)
    waiting_older = await carrier_order(session, shop, shopper, status="refused", ago=8 * DAY)
    back_now = await carrier_order(
        session,
        shop,
        shopper,
        status="returned",
        ago=12 * DAY,
        return_received_at=datetime.now(UTC) - 2 * DAY,
    )
    forgotten = await carrier_order(
        session,
        shop,
        shopper,
        status="returned",
        ago=60 * DAY,
        return_received_at=datetime.now(UTC) - 50 * DAY,
    )
    board = await get_board(api, shop.headers)
    ids = [r["order_id"] for r in board["returns"]]
    assert ids == [str(waiting_older.id), str(waiting.id), str(back_now.id)]
    assert str(forgotten.id) not in ids  # back for more than `store_board_returns_days` days
    older, _, done = board["returns"]
    assert older["status"] == "refused" and older["came_back"] is False
    assert older["return_received_at"] is None and older["reference"] == waiting_older.reference
    assert older["governorate"]["code"] == "tunis"
    assert done["came_back"] is True and done["return_received_at"] is not None


async def test_the_store_ticks_a_parcel_that_came_back_and_its_stock_goes_on_sale(
    api, session, signup, shop
):
    _, user_id = await buyer(session, signup)
    product = await make_product(
        session, shop.profile.id, shop.user_id, stock={("beige", "m"): 10}, name="Robe lin beige"
    )
    options = {"colour": "beige", "size_clothes": "m"}
    order = await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=user_id,
        lines=[(product, options, 3)],
        steps=("confirmed", "shipped"),
    )

    async def stock() -> int:
        row = await session.scalar(
            select(ProductVariant)
            .where(ProductVariant.product_id == product.id)
            .execution_options(populate_existing=True)
        )
        return row.stock

    assert await stock() == 7
    # the parcel is marked as coming back without its stock given back yet
    await session.execute(update(Order).where(Order.id == order.id).values(status="returned"))
    await session.commit()
    r = await api.post(f"{API}/me/store/orders/{order.id}/came-back", headers=shop.headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "returned" and body["stock_back"] is True
    assert body["order_id"] == str(order.id) and body["return_received_at"]
    assert await stock() == 10
    first_date = body["return_received_at"]
    # twice is fine: nothing is given back again, the first date stays
    r = await api.post(f"{API}/me/store/orders/{order.id}/came-back", headers=shop.headers)
    assert r.status_code == 200 and r.json()["return_received_at"] == first_date
    assert await stock() == 10
    lines = await session.scalars(select(OrderLine).where(OrderLine.order_id == order.id))
    assert all(line.stock_returned_at is not None for line in lines)
    board = await get_board(api, shop.headers)
    [row] = board["returns"]
    assert row["came_back"] is True and row["return_received_at"] == first_date
    entries = await session.scalars(
        select(AuditLog).where(AuditLog.action == "store.order_came_back")
    )
    assert len(entries.all()) == 1  # the second tick wrote nothing


async def test_a_parcel_marked_returned_by_the_flow_is_not_given_back_twice(
    api, session, signup, shop
):
    """`order_flow.move()` already puts the stock back when the order is marked returned: ticking
    "came back" afterwards only records the date."""
    _, user_id = await buyer(session, signup)
    product = await make_product(
        session, shop.profile.id, shop.user_id, stock={("beige", "m"): 10}, name="Robe lin beige"
    )
    order = await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=user_id,
        lines=[(product, {"colour": "beige", "size_clothes": "m"}, 2)],
        steps=("confirmed", "shipped", "returned"),
    )
    r = await api.post(f"{API}/me/store/orders/{order.id}/came-back", headers=shop.headers)
    assert r.status_code == 200, r.text
    row = await session.scalar(
        select(ProductVariant)
        .where(ProductVariant.product_id == product.id)
        .execution_options(populate_existing=True)
    )
    assert row.stock == 10  # 10 - 2 taken + 2 given back once


async def test_a_book_order_that_came_back_records_the_date_only(api, session, shop, shopper):
    order = await carrier_order(session, shop, shopper, status="returned")
    r = await api.post(f"{API}/me/store/orders/{order.id}/came-back", headers=shop.headers)
    assert r.status_code == 200 and r.json()["stock_back"] is False


@pytest.mark.parametrize("status", ["delivered", "shipped", "confirmed", "pending_confirmation"])
async def test_only_a_returned_parcel_can_come_back(api, session, shop, shopper, status):
    order = await carrier_order(session, shop, shopper, status=status)
    r = await api.post(f"{API}/me/store/orders/{order.id}/came-back", headers=shop.headers)
    assert r.status_code == 409 and code(r) == "not_returned"
    await session.refresh(order)
    assert order.return_received_at is None


# ---------- the companies the store works with ----------


async def test_a_company_with_nothing_on_the_way_or_owed_is_listed_only_if_used_lately(
    api, session, shop, shopper
):
    now = datetime.now(UTC)
    await carrier_order(
        session,
        shop,
        shopper,
        carrier="intigo",
        remitted_at=now,
        remitted_amount=Decimal("96.000"),
        shipped_at=now - 5 * DAY,
    )
    await carrier_order(
        session,
        shop,
        shopper,
        carrier="jax",
        remitted_at=now,
        remitted_amount=Decimal("96.000"),
        shipped_at=now - 200 * DAY,
    )
    board = await get_board(api, shop.headers)
    assert [c["code"] for c in board["carriers"]] == ["intigo"]
    row = board["carriers"][0]
    assert (row["in_transit"], row["delivered_unpaid"]) == (0, 0)
    assert row["cash_waiting"] == "0.000" and row["cash_waiting_over"] == "0.000"
