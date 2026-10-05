"""A world for the saved page tests (build map 8c, Part A): a member, an open store with a few
products, a second store, a community with a post, and small helpers to save, read the page and
move things in time (a product's price, its stock, a comment) the way the store and the others do.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import update

from app.models.catalogue import Product, ProductEvent, ProductVariant
from app.models.community import Community, Post, Reaction
from app.models.saved import SavedDetail
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, open_store, relax_limits

ITEMS = f"{API}/me/saved/items"


@dataclass
class SavedWorld:
    member: dict[str, str]
    member_id: uuid.UUID
    other: dict[str, str]  # a second member: never sees the first one's saves
    other_id: uuid.UUID
    shop: Shop
    robe: Product  # 89 DT, in stock
    jupe: Product  # 58 DT, in stock
    panier: Product  # sold out
    community: Community
    post: Post  # a discussion by the other member


async def build(session, signup, verified_stores) -> SavedWorld:
    await relax_limits(session)
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    member, member_id = await buyer(session, signup)
    other, other_id = await buyer(session, signup)
    robe = await make_product(
        session, shop.profile.id, shop.user_id, name="Robe lin beige", price="89.000"
    )
    jupe = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Jupe plissée noire",
        description="Jupe plissée mi-longue, taille élastique.",
        price="58.000",
        type_code=None,
        axes=("size_clothes",),
        stock={("m",): 4},
        hashtags=["jupe"],
    )
    panier = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Panier osier",
        description="Petit panier tressé à la main.",
        price="35.000",
        category="home",
        type_code=None,
        axes=(),
        stock={(): 0},
        hashtags=["osier"],
    )
    community = Community(slug="fashion", name="Fashion")
    session.add(community)
    await session.flush()
    post = Post(
        community_id=community.id,
        author_user_id=other_id,
        kind="discussion",
        title="Quelle taille pour le lin ?",
        body="Je fais du M, je prends M ou L ?",
    )
    session.add(post)
    await session.commit()
    return SavedWorld(member, member_id, other, other_id, shop, robe, jupe, panier, community, post)


# ---------- the page ----------


async def page(api, headers, **params) -> dict:
    r = await api.get(ITEMS, params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def keys(api, headers, **params) -> list[str]:
    return [i["key"] for i in (await page(api, headers, **params))["items"]]


async def item(api, headers, key: str) -> dict:
    """The one item with this key, from the whole page."""
    found = [i for i in (await page(api, headers, limit=60))["items"] if i["key"] == key]
    assert len(found) == 1, f"{key}: {found}"
    return found[0]


async def save_product(api, headers, product) -> None:
    r = await api.put(f"{API}/market/products/{product.id}/save", headers=headers)
    assert r.status_code == 200, r.text


async def save_post(api, headers, post) -> None:
    r = await api.put(f"{API}/posts/{post.id}/reactions/save", headers=headers)
    assert r.status_code == 200, r.text


async def follow_store(api, headers, shop: Shop) -> None:
    r = await api.put(f"{API}/stores/{shop.profile.id}/follow", headers=headers)
    assert r.status_code == 200, r.text


async def put(api, headers, type_: str, ident, **body):
    return await api.put(f"{ITEMS}/{type_}/{ident}", json=body, headers=headers)


# ---------- moving things in time ----------


def hours_ago(n: float) -> datetime:
    return datetime.now(UTC) - timedelta(hours=n)


async def age_save(session, user_id, target_type: str, target_id, hours: float) -> None:
    """The save happened `hours` ago (the page measures "since" from the day it was saved)."""
    await session.execute(
        update(Reaction)
        .where(
            Reaction.user_id == user_id,
            Reaction.target_type == target_type,
            Reaction.target_id == target_id,
            Reaction.kind == "save",
        )
        .values(created_at=hours_ago(hours))
    )
    await session.commit()


async def set_seen(session, user_id, target_type: str, target_id, hours: float | None) -> None:
    """The member's last look at it, `hours` ago (None: never)."""
    await session.execute(
        update(SavedDetail)
        .where(
            SavedDetail.user_id == user_id,
            SavedDetail.target_type == target_type,
            SavedDetail.target_id == target_id,
        )
        .values(seen_at=hours_ago(hours) if hours is not None else None)
    )
    await session.commit()


async def change_price(session, product: Product, new: str, *, hours: float = 0.0) -> None:
    """The store changes the price (the price and its history, as the catalogue does)."""
    old = product.price
    product.price = Decimal(new)
    session.add(
        ProductEvent(
            product_id=product.id,
            kind="price_changed",
            data={"old": str(old), "new": new},
            created_at=hours_ago(hours),
        )
    )
    await session.commit()


async def set_stock(session, product: Product, stock: int, *, event: str | None, hours=0.0) -> None:
    """Every cell of the grid holds `stock`; `event` writes sold_out / back_in_stock."""
    from sqlalchemy import select

    for cell in await session.scalars(
        select(ProductVariant).where(ProductVariant.product_id == product.id)
    ):
        cell.stock = stock
    if event:
        session.add(
            ProductEvent(
                product_id=product.id,
                kind=event,
                data={"options": {}, "total": stock},
                created_at=hours_ago(hours),
            )
        )
    await session.commit()


async def add_event(session, product: Product, kind: str, *, hours: float = 0.0) -> None:
    session.add(
        ProductEvent(product_id=product.id, kind=kind, data={}, created_at=hours_ago(hours))
    )
    await session.commit()
