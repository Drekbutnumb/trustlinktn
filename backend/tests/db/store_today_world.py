"""Data for the tests of "Aujourd'hui" (section 9a, part A): an open verified store with a product,
a buyer, and helpers to read the queue (through the API, or through the service at a fixed time so
the groups do not depend on the hour the test runs), to set the store's rules and to move an order's
dates. People and stores are invented."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.core.tz import TUNIS
from app.models.catalogue import Product
from app.models.commerce import Order
from app.models.users import User
from app.services.store_today.today import TodayService
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, code, open_store
from tests.db.store_order_factory import make_market_order

__all__ = [
    "API",
    "NOW",
    "M",
    "Today",
    "ago",
    "code",
    "get_today",
    "kinds",
    "make_today",
    "order_at",
    "put_rules",
    "tasks",
    "today_at",
]

M = {"colour": "beige", "size_clothes": "m"}
L = {"colour": "beige", "size_clothes": "l"}
# A fixed "now" (Tuesday 10:00 in Tunis): the end of today is 2026-10-07 00:00, of tomorrow 10-08.
NOW = datetime(2026, 10, 6, 10, 0, tzinfo=TUNIS)


@dataclass
class Today:
    shop: Shop
    buyer_headers: dict
    buyer_id: uuid.UUID
    product: Product


async def make_today(
    session, signup, verified_stores, name: str = "Chic Store", **shop_kw
) -> Today:
    """An open store (Chic Store by default) with one product (two sizes, 30 each) and a buyer."""
    shop = await open_store(session, signup, verified_stores, name=name, **shop_kw)
    headers, buyer_id = await buyer(session, signup)
    product = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Robe lin beige",
        stock={("beige", "m"): 30, ("beige", "l"): 30},
    )
    return Today(shop, headers, buyer_id, product)


def ago(moment: datetime) -> timedelta:
    """How long before the real now `moment` is (for the factories that count back from now)."""
    return datetime.now(UTC) - moment


async def order_at(session, w: Today, *, created: datetime | None = None, steps=(), **fields):
    """A Marché order of the buyer (one robe in M), created at `created` when given, then moved
    through `steps`; `fields` are set on the row afterwards (expected_on, governorate_code...)."""
    order = await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(w.product, M, 1)],
        steps=steps,
    )
    values = dict(fields)
    if created is not None:
        values["created_at"] = created
    if values:
        await session.execute(update(Order).where(Order.id == order.id).values(**values))
        await session.commit()
        await session.refresh(order)
    return order


async def today_at(session, w: Today, now: datetime = NOW) -> dict:
    """The queue as the service builds it at a fixed time (the JSON the route would send)."""
    user = await session.get_one(User, w.shop.user_id)
    out = await TodayService(session).get(user, now=now)
    return out.model_dump(mode="json")


async def get_today(api, w: Today) -> dict:
    r = await api.get(f"{API}/me/store/today", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


def tasks(today: dict, kind: str | None = None) -> list[dict]:
    """Every task of the queue (all groups), only of this kind when named."""
    return [t for g in today["groups"] for t in g["tasks"] if kind is None or t["kind"] == kind]


def kinds(today: dict) -> list[str]:
    return [t["kind"] for t in tasks(today)]


async def put_rules(api, w: Today, **body):
    return await api.put(f"{API}/me/store/rules", json=body, headers=w.shop.headers)
