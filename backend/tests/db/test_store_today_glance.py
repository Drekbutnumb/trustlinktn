"""The top of "Ma boutique", tab Aujourd'hui (DSH-1): one number for what waits and the most urgent
task, what moved since yesterday at this hour, orders today against yesterday at the same hour, the
cash the carriers hold, seven days of orders; and the numbers on the tabs. Invented stores."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.core.tz import TUNIS
from app.models.commerce import Order
from app.models.users import User
from app.services.store_today.glance import GlanceService
from tests.db.market_world import buyer, relax_limits
from tests.db.store_today_world import API, code, make_today, order_at

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def w(session, signup, verified_stores):
    return await make_today(session, signup, verified_stores)


async def test_only_the_verified_store_owner_reads_them(api, session, signup):
    assert (await api.get(f"{API}/me/store/today/glance")).status_code == 401
    headers, _ = await buyer(session, signup)
    for path in ("today/glance", "tab-counts"):
        r = await api.get(f"{API}/me/store/{path}", headers=headers)
        assert (r.status_code, code(r)) == (404, "no_store")


async def test_a_quiet_store(api, w):
    r = await api.get(f"{API}/me/store/today/glance", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    g = r.json()
    assert g["count"] == 0 and g["most_urgent"] is None
    assert g["orders_today"] == 0 and g["week_total"] == 0 and len(g["week"]) == 7
    assert g["cash_waiting"] == "0.000" and g["cash_parcels"] == 0
    r = await api.get(f"{API}/me/store/tab-counts", headers=w.shop.headers)
    counts = r.json()
    assert {k: counts[k] for k in ("today", "orders", "messages", "reputation")} == {
        "today": 0,
        "orders": 0,
        "messages": 0,
        "reputation": 0,
    }
    assert counts["store"]["name"] == "Chic Store" and counts["store"]["tier"]
    assert "score" not in r.text


async def test_orders_today_against_yesterday_and_the_week(session, w):
    now = datetime.now(UTC)
    await order_at(session, w)  # placed now: today, waits for a confirmation
    await order_at(session, w, created=now - timedelta(days=1, minutes=5))  # yesterday, earlier
    await order_at(session, w, created=now - timedelta(days=10))  # the week before
    user = await session.get_one(User, w.shop.user_id)
    g = await GlanceService(session).glance(user, now)
    assert g.orders_today == 1
    assert g.orders_yesterday >= 1
    assert g.week[-1].day == now.astimezone(TUNIS).date() and g.week[-1].orders == 1
    assert g.week_total >= 2 and g.week_before == 1
    assert g.count >= 1 and g.most_urgent is not None
    assert g.since.orders >= 1


async def test_the_cash_the_carriers_hold(api, session, w):
    order = await order_at(session, w, steps=("confirmed", "shipped", "delivered"))
    await session.execute(update(Order).where(Order.id == order.id).values(payment_method="cod"))
    await session.commit()
    g = (await api.get(f"{API}/me/store/today/glance", headers=w.shop.headers)).json()
    assert g["cash_parcels"] == 1 and float(g["cash_waiting"]) > 0


async def test_the_tab_counts_follow_the_queue(api, session, w):
    await order_at(session, w)  # to confirm
    await order_at(session, w, steps=("confirmed",))  # to ship
    today = (await api.get(f"{API}/me/store/today", headers=w.shop.headers)).json()
    counts = (await api.get(f"{API}/me/store/tab-counts", headers=w.shop.headers)).json()
    assert counts["today"] == sum(len(g["tasks"]) for g in today["groups"])
    assert counts["orders"] == today["tiles"]["to_confirm"] + today["tiles"]["to_ship"] == 2
    assert counts["reputation"] == today["tiles"]["to_answer"]
