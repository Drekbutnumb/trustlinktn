"""A post that shares a product (COM-4): anyone shares a published product as a big or a mini
card; a store posts its own product as the store, in a category community only and a few a day;
the card is always live (today's price and stock); an unavailable product has no card. Hard rules:
never a paid boost, the text guard applies, a store's level is not touched by what is said about
its product."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product, ProductVariant
from app.models.commerce import Order, OrderLine
from app.models.community import Community, Post
from app.models.stores import StoreDetails
from app.models.system import Setting
from app.models.users import User
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, code, open_store, relax_limits

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@dataclass
class World:
    shop: Shop
    robe: Product
    buyer: dict[str, str]
    buyer_id: uuid.UUID
    admin: dict[str, str]


@pytest.fixture
async def world(api, session, signup, verified_stores) -> World:
    """A store with a dress, a buyer, three communities: Fashion and Beauty (category communities)
    and "Avant d'acheter" (a help community, no category)."""
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    robe = await make_product(
        session, shop.profile.id, shop.user_id, name="Robe lin beige", price="89.000"
    )
    headers, user_id = await buyer(session, signup)
    _, admin_id = await signup("22000999")
    await session.execute(update(User).where(User.id == admin_id).values(role_code="admin"))
    await session.commit()
    admin, _ = await signup("22000999")
    for slug, name, category in (
        ("fashion", "Fashion", "fashion"),
        ("beauty", "Beauty", "beauty"),
        ("avant-achat", "Avant d'acheter", None),
    ):
        r = await api.post(
            f"{API}/communities",
            json={"slug": slug, "name": name, "product_category_code": category},
            headers=admin,
        )
        assert r.status_code == 201, r.text
        assert r.json()["product_category_code"] == category
    return World(shop, robe, headers, user_id, admin)


async def share(api, headers, product, community="fashion", card="big", **extra):
    body = {
        "community": community,
        "kind": "shared_product",
        "product_id": str(product.id),
        "product_card": card,
        **extra,
    }
    return await api.post(f"{API}/posts", json=body, headers=headers)


# ---------- anyone shares ----------


async def test_anyone_shares_a_product_under_their_own_nickname(api, session, world):
    r = await share(api, world.buyer, world.robe, body="Très jolie robe, taille normalement.")
    assert r.status_code == 201, r.text
    post = r.json()
    assert post["kind"] == "shared_product" and post["community"]["slug"] == "fashion"
    assert post["title"] == "Robe lin beige"  # the product's name, unless the writer wrote a title
    assert post["body"] == "Très jolie robe, taille normalement."
    assert post["author"]["kind"] == "user" and post["author"]["user_id"] == str(world.buyer_id)
    assert post["price"] is None  # the card carries the price, never the post
    shared = post["shared_product"]
    assert shared["available"] is True and shared["shape"] == "big"
    assert shared["verified_purchase"] is False  # until orders exist
    card = shared["card"]
    assert card["id"] == str(world.robe.id) and card["name"] == "Robe lin beige"
    assert card["price"] == "89.000" and card["store"]["name"] == "Chic Store"
    assert card["sold_out"] is False and card["category_code"] == "fashion"
    row = await session.get(Post, uuid.UUID(post["id"]))
    assert row.shared_product_id == world.robe.id and row.product_card == "big"
    assert row.store_profile_id is None
    # Another kind of post has no product card.
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Une question", "body": "Où acheter ?"},
        headers=world.buyer,
    )
    assert r.json()["shared_product"] is None


async def test_the_card_is_always_live(api, session, world):
    post = (await share(api, world.buyer, world.robe, card="mini")).json()
    assert post["shared_product"]["shape"] == "mini"
    # The price changes, a promotion starts, then everything sells out: the post follows.
    await session.execute(
        update(Product)
        .where(Product.id == world.robe.id)
        .values(
            price=99,
            promo_price=79,
            promo_ends_at=datetime.now(UTC) + timedelta(days=2),
        )
    )
    await session.commit()
    card = (await api.get(f"{API}/posts/{post['id']}")).json()["shared_product"]["card"]
    assert card["price"] == "99.000" and card["promo_price"] == "79.000"
    await session.execute(
        update(ProductVariant).where(ProductVariant.product_id == world.robe.id).values(stock=0)
    )
    await session.commit()
    card = (await api.get(f"{API}/posts/{post['id']}")).json()["shared_product"]["card"]
    assert card["sold_out"] is True  # "Me prévenir" instead of "Commander"
    # The card reads the reader's own state and governorate like any card.
    r = await api.put(f"{API}/market/products/{world.robe.id}/save", headers=world.buyer)
    assert r.status_code == 200
    card = (await api.get(f"{API}/posts/{post['id']}", headers=world.buyer)).json()[
        "shared_product"
    ]["card"]
    assert card["viewer"]["saved"] is True
    r = await api.put(f"{API}/me/market/governorate", json={"code": "sfax"}, headers=world.buyer)
    card = (await api.get(f"{API}/posts/{post['id']}", headers=world.buyer)).json()[
        "shared_product"
    ]["card"]
    assert card["delivery"]["governorate"] == "sfax" and card["delivery"]["total"] == "86.000"


async def test_a_product_that_leaves_the_marche_has_no_card(api, session, world):
    post = (await share(api, world.buyer, world.robe)).json()
    await session.execute(
        update(Product).where(Product.id == world.robe.id).values(status="paused")
    )
    await session.commit()
    out = (await api.get(f"{API}/posts/{post['id']}")).json()
    assert out["shared_product"] == {
        "available": False,
        "shape": "big",
        "card": None,
        "verified_purchase": False,
    }
    assert out["title"] == "Robe lin beige"  # the post itself stays


async def test_the_feed_carries_the_card_too(api, world):
    await share(api, world.buyer, world.robe)
    r = await api.get(f"{API}/feed", params={"community": "fashion", "tab": "latest"})
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert [i["kind"] for i in items] == ["shared_product"]
    assert items[0]["shared_product"]["card"]["name"] == "Robe lin beige"


async def test_a_buyer_may_share_in_a_help_community_too(api, world):
    r = await share(api, world.buyer, world.robe, community="avant-achat")
    assert r.status_code == 201, r.text
    assert r.json()["author"]["kind"] == "user"


async def test_own_words_and_pictures_follow_the_post_rules(api, world):
    r = await share(api, world.buyer, world.robe, title="Ma robe de l'été")
    assert r.json()["title"] == "Ma robe de l'été"
    r = await share(api, world.buyer, world.robe, body="Appelez-moi au 22 123 456")
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"
    r = await share(api, world.buyer, world.robe, title="Une arnaque cette robe")
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert r.json()["error"]["field"] == "title"
    r = await share(api, world.buyer, world.robe, price="10.000")
    assert r.status_code == 422 and code(r) == "price_not_allowed"  # never a price on the post
    r = await share(api, world.buyer, world.robe, media_ids=[str(uuid.uuid4())])
    assert r.status_code == 422 and code(r) == "media_invalid"


# ---------- errors ----------


async def test_what_can_not_be_shared(api, session, world):
    draft = await make_product(
        session, world.shop.profile.id, world.shop.user_id, name="Brouillon", status="draft"
    )
    r = await share(api, world.buyer, draft)
    assert r.status_code == 404 and code(r) == "product_not_found"
    ghost = Product(id=uuid.uuid4())
    r = await share(api, world.buyer, ghost)
    assert r.status_code == 404 and code(r) == "product_not_found"
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "kind": "shared_product", "product_card": "big"},
        headers=world.buyer,
    )
    assert r.status_code == 422 and code(r) == "product_required"
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "kind": "shared_product", "product_id": str(world.robe.id)},
        headers=world.buyer,
    )
    assert r.status_code == 422 and code(r) == "product_card_required"
    r = await share(api, world.buyer, world.robe, card="huge")
    assert r.status_code == 422 and code(r) == "invalid_input"
    r = await api.post(
        f"{API}/posts",
        json={
            "community": "fashion",
            "title": "Une question",
            "product_id": str(world.robe.id),
            "product_card": "big",
        },
        headers=world.buyer,
    )
    assert r.status_code == 422 and code(r) == "product_not_allowed"  # only this kind carries one
    r = await share(api, world.buyer, world.robe, community="inconnue")
    assert r.status_code == 404 and code(r) == "community_not_found"
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "kind": "shared_product", "product_id": str(world.robe.id)},
    )
    assert r.status_code == 401
    # A store that closed takes its products off the posts' reach (a paused one stays listed).
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == world.shop.profile.id)
        .values(status="closed")
    )
    await session.commit()
    r = await share(api, world.buyer, world.robe)
    assert r.status_code == 404 and code(r) == "product_not_found"


async def test_an_archived_community_takes_no_product_post(api, world):
    r = await api.put(f"{API}/communities/fashion/archived", json={}, headers=world.admin)
    assert r.status_code == 200
    r = await share(api, world.buyer, world.robe)
    assert r.status_code == 409 and code(r) == "community_archived"


# ---------- a store shares its own product ----------


async def test_a_store_posts_its_own_product_as_the_store_in_a_category_community(
    api, session, world
):
    r = await share(api, world.shop.headers, world.robe, body="Nouvelle arrivée.")
    assert r.status_code == 201, r.text
    post = r.json()
    assert post["author"]["kind"] == "store" and post["author"]["store"]["verified"] is True
    assert post["author"]["user_id"] is None  # the person behind the store stays private
    assert post["shared_product"]["card"]["viewer"]["is_owner"] is True
    row = await session.get(Post, uuid.UUID(post["id"]))
    assert row.store_profile_id == world.shop.profile.id
    # Even without asking, the store's own product is posted as the store: no way round the rules.
    r = await share(api, world.shop.headers, world.robe, community="beauty")
    assert r.json()["author"]["kind"] == "store"


async def test_a_store_shares_in_the_category_communities_only(api, world):
    r = await share(api, world.shop.headers, world.robe, community="avant-achat")
    assert r.status_code == 409 and code(r) == "not_a_category_community"
    # The community says whether it is one: the composer shows "Produit" for a store only there.
    c = (await api.get(f"{API}/communities/avant-achat")).json()
    assert c["product_category_code"] is None
    assert (await api.get(f"{API}/communities/fashion")).json()[
        "product_category_code"
    ] == "fashion"


async def test_one_product_post_a_day_per_store_and_community(api, session, world):
    other = await make_product(
        session, world.shop.profile.id, world.shop.user_id, name="Chemise en lin blanc"
    )
    first = await share(api, world.shop.headers, world.robe)
    assert first.status_code == 201
    r = await share(api, world.shop.headers, other)  # a second one in Fashion, the same day
    assert r.status_code == 429 and code(r) == "store_product_post_limit"
    assert r.json()["error"]["retry_after_seconds"] > 0 and r.headers["retry-after"]
    # Another community is another count; and a buyer's share is not limited by it.
    assert (await share(api, world.shop.headers, other, community="beauty")).status_code == 201
    assert (await share(api, world.buyer, other)).status_code == 201
    # The setting: two a day, or none (a store shares no product).
    session.add(Setting(key="store_product_posts_per_day", value=2))
    await session.commit()
    assert (await share(api, world.shop.headers, other)).status_code == 201
    assert (await share(api, world.shop.headers, world.robe)).status_code == 429
    await session.execute(
        update(Setting).where(Setting.key == "store_product_posts_per_day").values(value=0)
    )
    await session.commit()
    r = await share(api, world.shop.headers, world.robe, community="beauty")
    assert r.status_code == 429 and code(r) == "store_product_post_limit"
    # After a day the count starts again, deleting the post does not.
    await session.execute(
        update(Setting).where(Setting.key == "store_product_posts_per_day").values(value=1)
    )
    await session.execute(
        update(Post)
        .where(Post.store_profile_id == world.shop.profile.id)
        .values(created_at=datetime.now(UTC) - timedelta(days=2))
    )
    await session.commit()
    assert (await share(api, world.shop.headers, world.robe)).status_code == 201


async def test_deleting_the_post_does_not_free_the_daily_count(api, world):
    post = (await share(api, world.shop.headers, world.robe)).json()
    r = await api.delete(f"{API}/posts/{post['id']}", headers=world.shop.headers)
    assert r.status_code == 204
    r = await share(api, world.shop.headers, world.robe)
    assert r.status_code == 429


async def test_a_store_id_must_be_the_products_own_store(
    api, session, signup, verified_stores, world
):
    stranger = await open_store(session, signup, verified_stores, name="Dar Rayhana")
    r = await share(
        api,
        stranger.headers,
        world.robe,
        store_profile_id=str(stranger.profile.id),  # a store, but not this product's
    )
    assert r.status_code == 422 and code(r) == "store_not_allowed"
    r = await share(api, stranger.headers, world.robe)  # under its own nickname: allowed
    assert r.status_code == 201 and r.json()["author"]["kind"] == "user"
    r = await share(api, world.buyer, world.robe, store_profile_id=str(world.shop.profile.id))
    assert r.status_code == 422 and code(r) == "store_not_allowed"
    r = await share(
        api, world.shop.headers, world.robe, store_profile_id=str(world.shop.profile.id)
    )
    assert r.status_code == 201  # the product's own store, said out loud: the same post


# ---------- admin: which communities are category communities ----------


async def test_an_admin_ties_a_community_to_a_category(api, session, world):
    r = await api.patch(
        f"{API}/communities/avant-achat",
        json={"product_category_code": "home"},
        headers=world.admin,
    )
    assert r.status_code == 200 and r.json()["product_category_code"] == "home"
    assert (
        await share(api, world.shop.headers, world.robe, community="avant-achat")
    ).status_code == 201
    r = await api.patch(
        f"{API}/communities/avant-achat", json={"product_category_code": None}, headers=world.admin
    )
    assert r.json()["product_category_code"] is None
    for bad in ("weapons", "atlantis"):  # never a forbidden category, never an unknown one
        r = await api.patch(
            f"{API}/communities/avant-achat",
            json={"product_category_code": bad},
            headers=world.admin,
        )
        assert r.status_code == 422 and code(r) == "invalid_category"
    r = await api.patch(
        f"{API}/communities/avant-achat",
        json={"product_category_code": "home"},
        headers=world.buyer,
    )
    assert r.status_code == 403
    community = await session.scalar(select(Community).where(Community.slug == "avant-achat"))
    assert community is not None


# ---------- "achat vérifié": computed from the writer's finished order ----------


async def order_of(session, world: World, status: str, *, product: Product | None = None) -> Order:
    """A Marché order of the world's buyer with one line of the product, in this state."""
    product = product or world.robe
    order = Order(
        reference=f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=world.shop.profile.id,
        seller_user_id=world.shop.user_id,
        buyer_identifier_id=await session.scalar(
            select(User.phone_identifier_id).where(User.id == world.buyer_id)
        ),
        buyer_user_id=world.buyer_id,
        buyer_confirmed_at=datetime.now(UTC),
        items=[],
        total=Decimal("89.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source="market",
        status=status,
    )
    session.add(order)
    await session.flush()
    session.add(
        OrderLine(
            order_id=order.id,
            product_id=product.id,
            options={},
            name=product.name,
            unit_price=Decimal("89.000"),
            quantity=1,
        )
    )
    await session.commit()
    return order


async def verified(api, post_id: str, headers=None) -> bool:
    r = await api.get(f"{API}/posts/{post_id}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["shared_product"]["verified_purchase"]


async def test_a_finished_order_of_the_writer_makes_it_a_verified_purchase(api, session, world):
    post = (await share(api, world.buyer, world.robe, card="mini")).json()
    assert await verified(api, post["id"]) is False  # she never ordered it
    other = await make_product(
        session, world.shop.profile.id, world.shop.user_id, name="Chemise blanche"
    )
    await order_of(session, world, "delivered", product=other)
    assert await verified(api, post["id"]) is False  # another product of the store does not count
    # an order that is not finished, or that did not stay with her, is not a purchase
    for status in ("pending_confirmation", "confirmed", "shipped", "cancelled", "returned"):
        await order_of(session, world, status)
        assert await verified(api, post["id"]) is False, status
    await order_of(session, world, "delivered")
    assert await verified(api, post["id"]) is True
    # the feed and the post page say the same, to anyone (a yes or no: no order, no date)
    feed = (await api.get(f"{API}/feed", params={"community": "fashion", "tab": "latest"})).json()
    assert [i["shared_product"]["verified_purchase"] for i in feed["items"]] == [True]
    assert await verified(api, post["id"], world.admin) is True


async def test_only_the_writer_s_own_order_counts_and_a_store_never_has_the_mark(
    api, session, world
):
    await order_of(session, world, "delivered")
    # somebody else who shares the same product has no order of her own
    mine = (await share(api, world.buyer, world.robe)).json()
    theirs = (await share(api, world.admin, world.robe, community="beauty")).json()
    assert await verified(api, mine["id"]) is True
    assert await verified(api, theirs["id"]) is False
    # the store sharing its own product does not buy from itself
    own = (await share(api, world.shop.headers, world.robe)).json()
    assert own["author"]["kind"] == "store"
    assert await verified(api, own["id"]) is False
