import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.commerce import Order, OrderContactView, OrderEvent
from app.models.users import User
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, open_store
from tests.db.store_order_factory import make_market_order

M = {"colour": "beige", "size_clothes": "m"}
PUBLIC = f"{API}/public/profiles"
ME = f"{API}/me"
STORE_ORDERS = f"{API}/me/store/orders"


@dataclass
class World:
    shop: Shop
    buyer_headers: dict
    buyer_id: uuid.UUID
    nickname: str
    product: Product


async def make_world(session, signup, verified_stores, *, phone: str | None = None) -> World:
    shop = await open_store(session, signup, verified_stores)
    if phone is None:
        headers, buyer_id = await buyer(session, signup)
    else:
        headers, user_id = await signup(phone)
        buyer_id = uuid.UUID(user_id)
    product = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        stock={("beige", "m"): 60, ("beige", "l"): 60},
        name="Robe lin beige",
    )
    nickname = (await session.get_one(User, buyer_id)).nickname
    return World(shop, headers, buyer_id, nickname or "", product)


async def place(session, w: World, *steps: str, shop: Shop | None = None, **kw) -> Order:
    shop = shop or w.shop
    product = w.product
    if shop is not w.shop:
        product = await make_product(
            session,
            shop.profile.id,
            shop.user_id,
            stock={("beige", "m"): 60, ("beige", "l"): 60},
            name="Sac camel",
        )
    return await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(product, M, 1)],
        steps=steps,
        step_ago=kw.pop("step_ago", timedelta(hours=2)),
        **kw,
    )


async def deliver(
    session,
    order: Order,
    *,
    delivered_ago: timedelta = timedelta(days=3),
    received_after: timedelta | None = timedelta(hours=10),
    went_well: bool | None = True,
    as_pictured: bool | None = True,
    shown: bool = True,
) -> Order:
    now = datetime.now(UTC)
    at = now - delivered_ago
    values = {"delivered_at": at, "status": "delivered", "confirmed_at": at - timedelta(days=1)}
    if received_after is not None:
        values["buyer_received_at"] = at + received_after
    if as_pictured is not None:
        values["as_pictured"] = as_pictured
        values["as_pictured_at"] = at + timedelta(hours=11)
    if went_well is not None:
        values["store_went_well"] = went_well
        values["store_answered_at"] = at + timedelta(hours=12)
    if shown and as_pictured is not None and went_well is not None:
        values["outcome_shown_at"] = at + timedelta(hours=13)
    await session.execute(update(Order).where(Order.id == order.id).values(**values))
    await session.commit()
    await session.refresh(order)
    return order


async def note(session, order: Order, text: str) -> None:
    session.add(OrderEvent(order_id=order.id, status=order.status, actor_user_id=None, note=text))
    await session.commit()


async def logged(session, order: Order | None = None, field: str | None = None) -> list:
    stmt = select(OrderContactView).order_by(OrderContactView.created_at, OrderContactView.id)
    if order is not None:
        stmt = stmt.where(OrderContactView.order_id == order.id)
    if field is not None:
        stmt = stmt.where(OrderContactView.field == field)
    return list(await session.scalars(stmt.execution_options(populate_existing=True)))


async def public(api, nickname: str, headers: dict | None = None, **params):
    return await api.get(f"{PUBLIC}/{nickname}", headers=headers or {}, params=params)


_SHOP = object()


async def store_view(api, w: World, order: Order, headers=_SHOP):
    headers = w.shop.headers if headers is _SHOP else headers
    return await public(api, w.nickname, headers, order_id=str(order.id))


async def record(api, headers: dict) -> dict:
    r = await api.get(f"{ME}/record", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def code(r) -> str:
    return r.json()["error"]["code"]
