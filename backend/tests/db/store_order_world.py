"""A world for the tests of the store's side of Marché orders (section 7a, part B): an open store
with a product, a buyer, and helpers to place orders (rows written directly), call the store's
routes and read what they left. Import `world` into a test module to use the fixture."""

import uuid
from dataclasses import dataclass

from sqlalchemy import select

from app.models.catalogue import Product, ProductVariant
from app.models.commerce import Order
from app.models.images import Notification
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, open_store
from tests.db.store_order_factory import make_market_order

STORE = f"{API}/me/store/orders"
M = {"colour": "beige", "size_clothes": "m"}
L = {"colour": "beige", "size_clothes": "l"}


@dataclass
class World:
    shop: Shop
    buyer_headers: dict
    buyer_id: uuid.UUID
    product: Product


async def make_world(session, signup, verified_stores) -> World:
    """An open store with one product (two sizes in stock) and a buyer account."""
    shop = await open_store(session, signup, verified_stores)
    headers, buyer_id = await buyer(session, signup)
    product = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        stock={("beige", "m"): 30, ("beige", "l"): 30},
        name="Robe lin beige",
    )
    return World(shop, headers, buyer_id, product)


async def place(session, w: World, *lines, **kw) -> Order:
    """A Marché order of the world's buyer at the world's store (one robe in M by default)."""
    return await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=list(lines) or [(w.product, M, 1)],
        **kw,
    )


async def listing(api, w: World, **params) -> dict:
    r = await api.get(STORE, headers=w.shop.headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


async def fresh(session, order: Order) -> Order:
    await session.refresh(order)
    return order


def ids(page: dict) -> set[str]:
    return {i["id"] for i in page["items"]}


async def stock(session, product: Product, options: dict) -> int:
    rows = (
        await session.scalars(
            select(ProductVariant)
            .where(ProductVariant.product_id == product.id)
            .execution_options(populate_existing=True)
        )
    ).all()
    return next(v.stock for v in rows if v.options == options)


async def told(session, user_id, kind: str) -> list[dict]:
    rows = await session.scalars(
        select(Notification).where(Notification.user_id == user_id, Notification.kind == kind)
    )
    return [n.payload for n in rows]


async def act(api, w: World, order: Order, what: str, body: dict | None = None, ok: bool = True):
    r = await api.post(f"{STORE}/{order.id}/{what}", json=body or {}, headers=w.shop.headers)
    if ok:
        assert r.status_code == 200, r.text
    return r
