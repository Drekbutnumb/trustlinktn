"""The home's Litiges side, the holes of 2026-10-16 (build map section 3, HOME-2 and HOME-4):
"Vos échéances" with the orders' deadlines, and "Chez les boutiques suivies" with the products and
the finished orders of the stores a reader follows. Stores and people are invented.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.core.crypto import get_crypto
from app.core.tz import TUNIS, tunis_today
from app.models.catalogue import ProductEvent
from app.models.claims import Claim
from app.models.commerce import Order
from app.models.community import StoreFollow
from app.models.system import Setting
from app.models.users import User
from app.services.identity.service import IdentityService
from tests.db import test_home
from tests.db.catalogue_factory import make_product
from tests.db.market_world import open_store
from tests.db.test_home import World, at, deadlines, due, news

# The home's world (a verified store, its owner, three buyers, a stranger, a moderator).
world = test_home.world


async def phone_identifier(session, user_id: str) -> uuid.UUID:
    return await session.scalar(
        select(User.phone_identifier_id).where(User.id == uuid.UUID(user_id))
    )


async def market_order(session, w: World, *, status: str, **fields) -> Order:
    """A Marché order of the buyer at the world's store, written directly (the timers' columns
    are what the deadlines read)."""
    order = Order(
        reference=f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=w.store.id,
        seller_user_id=uuid.UUID(w.ids["owner"]),
        buyer_identifier_id=await phone_identifier(session, w.ids["buyer"]),
        buyer_user_id=uuid.UUID(w.ids["buyer"]),
        buyer_confirmed_at=datetime.now(UTC),
        items=[{"name": "Robe lin beige", "qty": 1, "unit_price": "89.000"}],
        total=Decimal("96.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source=fields.pop("source", "market"),
        status=status,
        **fields,
    )
    session.add(order)
    await session.commit()
    return order


def day_index(when: datetime) -> int:
    return max((when.astimezone(TUNIS).date() - tunis_today()).days, 0)


def orders_only(body: dict) -> list[dict]:
    return [i for i in due(body) if i["kind"].startswith("order")]


# ---------- "Vos échéances": the orders ----------


async def test_a_placed_order_is_the_stores_to_confirm_and_the_buyers_wait(api, world, session):
    order = await market_order(session, world, status="pending_confirmation")
    when = order.created_at + timedelta(hours=24)  # order_confirm_hours

    for who, side, mine in (("owner", "store", True), ("buyer", "buyer", False)):
        body = await deadlines(api, world.h[who])
        [item] = orders_only(body)
        assert body["days"][day_index(when)]["items"] == [item]
        assert (item["kind"], item["side"], item["mine"]) == ("order_confirm", side, mine)
        assert at(item["deadline"]) == when and item["all_day"] is False
        assert item["link"] == f"/orders/{order.id}" and item["order_id"] == str(order.id)
        assert item["order_reference"] == order.reference and item["title"] == "Robe lin beige"
        assert item["store"]["profile_id"] == str(world.store.id)
        assert item["claim_id"] is None and item["case_number"] is None
    assert due(await deadlines(api, world.stranger)) == []


async def test_parcels_to_hand_over_are_counted_for_today_never_listed(api, world, session):
    await market_order(session, world, status="confirmed", confirmed_at=datetime.now(UTC))
    await market_order(session, world, status="confirmed", source="book")
    body = await deadlines(api, world.owner)
    [item] = body["days"][0]["items"]
    assert (item["kind"], item["side"], item["mine"], item["count"]) == (
        "orders_to_hand_over",
        "store",
        True,
        2,
    )
    assert item["all_day"] is True and item["link"] == "/dashboard/orders"
    assert item["order_id"] is None and item["order_reference"] is None  # no buyer, no number
    assert at(item["deadline"]).astimezone(TUNIS).date() == tunis_today()
    # A carrier order waits for the store: nothing is the buyer's.
    assert due(await deadlines(api, world.buyer)) == []


async def test_a_pickup_order_is_the_buyers_to_collect(api, world, session):
    confirmed = datetime.now(UTC) - timedelta(days=1)
    order = await market_order(
        session, world, status="confirmed", confirmed_at=confirmed, delivery_mode_code="pickup"
    )
    [item] = orders_only(await deadlines(api, world.buyer))
    assert (item["kind"], item["side"], item["mine"]) == ("order_pickup", "buyer", True)
    assert at(item["deadline"]) == confirmed + timedelta(days=3)  # pickup_hold_days
    assert item["link"] == f"/orders/{order.id}"
    # The store counts it with its parcels.
    [store] = orders_only(await deadlines(api, world.owner))
    assert (store["kind"], store["count"]) == ("orders_to_hand_over", 1)


async def test_a_delivered_order_asks_the_buyer_received_and_the_store_waits(api, world, session):
    delivered = datetime.now(UTC) - timedelta(days=1)
    await market_order(session, world, status="delivered", delivered_at=delivered)
    when = delivered + timedelta(days=3)  # order_auto_received_days
    for who, side, mine in (("buyer", "buyer", True), ("owner", "store", False)):
        [item] = orders_only(await deadlines(api, world.h[who]))
        assert (item["kind"], item["side"], item["mine"]) == ("order_received", side, mine)
        assert at(item["deadline"]) == when

    # Late: it shows today, with its real time.
    session.add(Setting(key="order_auto_received_days", value=0))
    await session.commit()
    body = await deadlines(api, world.buyer)
    [late] = body["days"][0]["items"]
    assert late["kind"] == "order_received" and at(late["deadline"]) < datetime.now(UTC)


async def test_the_order_book_has_no_timers(api, world, session):
    await market_order(
        session, world, status="delivered", source="book", delivered_at=datetime.now(UTC)
    )
    await market_order(session, world, status="pending_confirmation", source="book")
    assert orders_only(await deadlines(api, world.buyer)) == []
    assert orders_only(await deadlines(api, world.owner)) == []


async def test_how_it_went_until_both_answers_show(api, world, session):
    received = datetime.now(UTC) - timedelta(days=1)
    order = await market_order(
        session,
        world,
        status="delivered",
        delivered_at=received,
        buyer_received_at=received,
    )
    when = received + timedelta(days=7)  # order_outcome_days
    for who in ("buyer", "owner"):
        [item] = orders_only(await deadlines(api, world.h[who], days=14))
        assert (item["kind"], item["mine"]) == ("order_how_it_went", True)
        assert at(item["deadline"]) == when
    assert orders_only(await deadlines(api, world.buyer, days=3)) == []  # beyond the range

    # The buyer answered: she waits for the store.
    order.as_pictured, order.as_pictured_at = True, datetime.now(UTC)
    await session.commit()
    [mine] = orders_only(await deadlines(api, world.buyer, days=14))
    [theirs] = orders_only(await deadlines(api, world.owner, days=14))
    assert (mine["mine"], theirs["mine"]) == (False, True)

    # Both answers shown: nothing left.
    order.outcome_shown_at = datetime.now(UTC)
    await session.commit()
    assert orders_only(await deadlines(api, world.buyer, days=14)) == []


async def test_an_order_with_a_claim_has_no_how_it_went_clock(api, world, session):
    received = datetime.now(UTC) - timedelta(days=1)
    order = await market_order(
        session, world, status="delivered", delivered_at=received, buyer_received_at=received
    )
    ident_id = world.store.identifier_id
    cluster = await IdentityService(session, get_crypto()).cluster_id_of(ident_id)
    session.add(
        Claim(
            title="Commande non conforme",
            direction="buyer_to_seller",
            claimant_user_id=uuid.UUID(world.ids["buyer"]),
            target_identifier_id=ident_id,
            target_cluster_id=cluster,
            incident_date=date.today(),
            order_id=order.id,
        )
    )
    await session.commit()
    assert orders_only(await deadlines(api, world.buyer, days=14)) == []
    assert orders_only(await deadlines(api, world.owner, days=14)) == []


# ---------- "Chez les boutiques suivies": products and finished orders ----------


async def follow_shop(session, w: World, shop, who: str = "stranger") -> None:
    session.add(StoreFollow(user_id=uuid.UUID(w.ids[who]), profile_id=shop.profile.id))
    await session.commit()


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Maison Lina")


async def test_products_put_online_one_line_per_store_and_day(api, world, session, shop):
    await follow_shop(session, world, shop)
    first = await make_product(session, shop.profile.id, shop.user_id, name="Table ronde")
    [item] = await news(api, world.stranger)
    assert (item["kind"], item["count"]) == ("product_new", 1)
    assert item["product"] == {"id": str(first.id), "name": "Table ronde"}
    assert item["link"] == f"/products/{first.id}"
    assert item["store"]["profile_id"] == str(shop.profile.id) and item["case_number"] is None

    second = await make_product(session, shop.profile.id, shop.user_id, name="Chaise en hêtre")
    [item] = await news(api, world.stranger)
    assert item["count"] == 2 and item["product"]["id"] == str(second.id)  # the newest
    assert item["link"] == f"/stores/{shop.details.slug}"
    # Only the reader's follows, only public products.
    assert await news(api, world.buyer) == []
    await make_product(session, shop.profile.id, shop.user_id, name="Brouillon", status="draft")
    assert [i["count"] for i in await news(api, world.stranger)] == [2]


async def test_a_new_price_a_promotion_and_back_in_stock(api, world, session, shop):
    product = await make_product(session, shop.profile.id, shop.user_id, name="Robe lin beige")
    old = datetime.now(UTC) - timedelta(days=40)
    product.published_at = old  # put online long ago: not news any more
    await session.commit()
    await follow_shop(session, world, shop)
    assert await news(api, world.stranger) == []

    session.add(
        ProductEvent(
            product_id=product.id, kind="price_changed", data={"old": "89.000", "new": "79.000"}
        )
    )
    await session.commit()
    [price] = await news(api, world.stranger)
    assert price["kind"] == "product_price" and price["link"] == f"/products/{product.id}"
    assert (price["price_old"], price["price_new"], price["currency"]) == (
        "89.000",
        "79.000",
        "TND",
    )

    session.add(
        ProductEvent(
            product_id=product.id,
            kind="promo_started",
            data={"price": "79.000", "promo_price": "69.000", "ends_at": None},
        )
    )
    session.add(
        ProductEvent(product_id=product.id, kind="back_in_stock", data={"options": {}, "total": 2})
    )
    await session.commit()
    items = await news(api, world.stranger)
    # The newest price event of the product, and its return to stock.
    assert sorted(i["kind"] for i in items) == ["product_back", "product_price"]
    [price] = [i for i in items if i["kind"] == "product_price"]
    assert (price["price_old"], price["price_new"]) == ("79.000", "69.000")

    # A product taken off the Marché takes its news with it.
    product.status = "paused"
    await session.commit()
    assert await news(api, world.stranger) == []


async def test_a_promotion_it_was_put_online_with_is_not_a_price_change(api, world, session, shop):
    await follow_shop(session, world, shop)
    product = await make_product(session, shop.profile.id, shop.user_id, commit=False)
    session.add(
        ProductEvent(
            product_id=product.id,
            kind="promo_started",
            data={"price": "89.000", "promo_price": "79.000", "ends_at": None},
        )
    )
    await session.commit()
    assert [i["kind"] for i in await news(api, world.stranger)] == ["product_new"]


async def finished(session, shop, received: datetime, **fields) -> Order:
    order = Order(
        reference=f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=shop.profile.id,
        seller_user_id=shop.user_id,
        buyer_identifier_id=await phone_identifier(session, str(shop.user_id)),
        items=[],
        total=Decimal("10.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source="market",
        status=fields.pop("status", "delivered"),
        delivered_at=received,
        buyer_received_at=fields.pop("buyer_received_at", received),
        **fields,
    )
    session.add(order)
    await session.commit()
    return order


async def test_finished_orders_one_line_with_the_count_reached(api, world, session, shop):
    await follow_shop(session, world, shop)
    await finished(session, shop, datetime.now(UTC) - timedelta(days=60))  # counts, not news
    assert await news(api, world.stranger) == []

    newest = datetime.now(UTC) - timedelta(hours=2)
    await finished(session, shop, datetime.now(UTC) - timedelta(days=3))
    await finished(session, shop, newest)
    # Not finished: delivered without "received", or "not received".
    await finished(session, shop, datetime.now(UTC), buyer_received_at=None)
    await finished(session, shop, datetime.now(UTC), buyer_not_received_at=datetime.now(UTC))
    [item] = await news(api, world.stranger)
    assert (item["kind"], item["count"]) == ("order_milestone", 3)
    assert at(item["at"]) == newest and item["link"] == f"/stores/{shop.details.slug}"
    assert item["product"] is None and item["case_number"] is None


async def test_the_cap_holds_across_every_kind_newest_first(api, world, session, shop):
    await follow_shop(session, world, shop)
    await finished(session, shop, datetime.now(UTC) - timedelta(days=1))
    await make_product(session, shop.profile.id, shop.user_id)
    items = await news(api, world.stranger)
    assert [i["kind"] for i in items] == ["product_new", "order_milestone"]
    session.add(Setting(key="home_news_max_items", value=1))
    await session.commit()
    assert [i["kind"] for i in await news(api, world.stranger)] == ["product_new"]
