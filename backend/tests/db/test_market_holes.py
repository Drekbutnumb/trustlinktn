"""The Marché holes of 2026-10-16 (package "marche-and-checkout"): "reçu comme sur la photo" per
product (card and window, from the minimum of answers), "a commandé · reçue le …" next to a buyer's
comment and the Acheteurs tab, a buyer's first words on the card, the originals flag, the buyers'
checked photos, the new filters (options, sheet lines, "livré chez moi", "livraison en 48 h"), the
filter rows of a category and saved searches that keep them.

Hard rules: facts only; numbers only from the minimum of answers; a buyer's photo only once a
moderator checked it; a comment of an account the reader hides is never quoted on a card."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.core.tz import TUNIS
from app.models.catalogue import MarketSearch as MarketSearchLog
from app.models.catalogue import ProductComment
from app.models.commerce import StoreRating
from app.models.community import Media
from app.models.images import Image
from app.models.stores import StoreDelivery, StoreDeliveryZone
from app.models.system import Setting
from app.models.users import User
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, add_photo, buyer, code, open_store, relax_limits
from tests.db.store_order_factory import make_market_order

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def finished(session, shop, buyer_id, product, *, pictured: bool | None = True, days=3):
    """A Marché order of the product, delivered and received `days` ago, with its "comme sur la
    photo ?" answer shown (or no answer)."""
    order = await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=buyer_id,
        lines=[(product, {"colour": "beige", "size_clothes": "m"}, 1)],
    )
    at = datetime.now(UTC) - timedelta(days=days)
    order.status = "delivered"
    order.buyer_received_at = at
    if pictured is not None:
        order.as_pictured, order.as_pictured_at, order.outcome_shown_at = pictured, at, at
    await session.commit()
    return order


async def listing(api, headers=None, **params) -> list[dict]:
    r = await api.get(f"{API}/market/products", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def window(api, product, headers=None) -> dict:
    r = await api.get(f"{API}/market/products/{product.id}", headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


async def card_of(api, product, headers=None) -> dict:
    return next(c for c in await listing(api, headers) if c["id"] == str(product.id))


# ---------- "reçu comme sur la photo" ----------


async def test_as_pictured_shows_from_the_minimum_of_answers(api, session, signup, chic):
    robe = await make_product(
        session, chic.profile.id, chic.user_id, name="Robe lin", stock={("beige", "m"): 9}
    )
    other = await make_product(session, chic.profile.id, chic.user_id, name="Autre robe")
    ids = [(await buyer(session, signup))[1] for _ in range(3)]
    await finished(session, chic, ids[0], robe, pictured=True)
    await finished(session, chic, ids[1], robe, pictured=False)
    await finished(session, chic, ids[2], other, pictured=True)  # another product: not counted
    hidden = {"available": False, "yes": None, "answered": None, "minimum": 3}
    assert (await card_of(api, robe))["as_pictured"] == hidden  # 2 answers: not enough
    assert (await window(api, robe))["as_pictured"] == hidden
    late = (await buyer(session, signup))[1]
    await finished(session, chic, late, robe, pictured=True)
    await finished(session, chic, late, robe, pictured=None)  # no answer yet: not counted
    shown = {"available": True, "yes": 2, "answered": 3, "minimum": 3}
    assert (await card_of(api, robe))["as_pictured"] == shown
    assert (await window(api, robe))["as_pictured"] == shown
    # the minimum is a setting
    session.add(Setting(key="market_as_pictured_min_answers", value=5))
    await session.commit()
    assert (await card_of(api, robe))["as_pictured"]["available"] is False


# ---------- who ordered it: the thread and the card ----------


async def test_a_buyer_who_received_it_carries_the_fact(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    nadia_h, nadia = await buyer(session, signup)
    salma_h, _ = await buyer(session, signup)
    order = await finished(session, chic, nadia, robe, days=2)
    for headers, body in [
        (salma_h, "Elle taille comment ?"),
        (nadia_h, "Reçue comme sur la photo, le lin est épais."),
    ]:
        r = await api.post(
            f"{API}/market/products/{robe.id}/comments", json={"body": body}, headers=headers
        )
        assert r.status_code == 201, r.text
    out = (
        await api.get(f"{API}/market/products/{robe.id}/comments", params={"sort": "new"})
    ).json()
    assert out["counts"]["buyers"] == 1
    by_body = {c["body"]: c for c in out["items"]}
    mine = by_body["Reçue comme sur la photo, le lin est épais."]
    day = order.buyer_received_at.astimezone(TUNIS).date().isoformat()
    assert mine["ordered"] == {"received_at": day}
    assert by_body["Elle taille comment ?"]["ordered"] is None
    nick = (await session.get(User, nadia)).nickname
    assert mine["author"]["nickname"] == nick  # her profile's address
    # the Acheteurs tab: only her words
    tab = (
        await api.get(f"{API}/market/products/{robe.id}/comments", params={"filter": "buyers"})
    ).json()
    assert [c["body"] for c in tab["items"]] == ["Reçue comme sur la photo, le lin est épais."]
    # the card quotes her first words, with the fact
    first = (await card_of(api, robe))["first_words"]
    assert first["author"] == nick and first["text"].startswith("Reçue comme sur la photo")
    assert first["received_on"] == mine["ordered"]["received_at"]


async def test_the_first_words_skip_what_is_not_visible(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    headers, nadia = await buyer(session, signup)
    await finished(session, chic, nadia, robe)
    r = await api.post(
        f"{API}/market/products/{robe.id}/comments", json={"body": "Très bien."}, headers=headers
    )
    comment = await session.get(ProductComment, uuid.UUID(r.json()["id"]))
    comment.status = "hidden"  # waiting for a moderator
    await session.commit()
    assert (await card_of(api, robe))["first_words"] is None
    # an order not received yet is no fact either
    jeans = await make_product(session, chic.profile.id, chic.user_id, name="Jean")
    other_h, other = await buyer(session, signup)
    await make_market_order(
        session,
        store_profile_id=chic.profile.id,
        store_user_id=chic.user_id,
        buyer_user_id=other,
        lines=[(jeans, {"colour": "beige", "size_clothes": "m"}, 1)],
    )
    await api.post(
        f"{API}/market/products/{jeans.id}/comments", json={"body": "Hâte !"}, headers=other_h
    )
    assert (await card_of(api, jeans))["first_words"] is None
    out = (await api.get(f"{API}/market/products/{jeans.id}/comments")).json()
    assert out["items"][0]["ordered"] is None and out["counts"]["buyers"] == 0


# ---------- photos ----------


async def test_originals_need_every_photo_registered_by_the_store(
    api, session, signup, verified_stores, chic
):
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    sha = b"o" * 32
    session.add(
        Image(
            source="original",
            status="indexed",
            profile_id=chic.profile.id,
            owner_user_id=chic.user_id,
            sha256=sha,
            phash=123456789,
        )
    )
    shot = Image(source="store_photo", status="indexed", profile_id=chic.profile.id, sha256=sha)
    session.add(shot)
    await session.commit()
    await add_photo(session, robe, chic.user_id, image_id=shot.id)
    assert (await card_of(api, robe))["originals"] is True
    assert (await window(api, robe))["originals"] is True
    # a second photo the store never registered: not every photo is an original any more
    other = Image(
        source="store_photo", status="indexed", profile_id=chic.profile.id, sha256=b"n" * 32
    )
    session.add(other)
    await session.commit()
    await add_photo(session, robe, chic.user_id, position=1, image_id=other.id)
    assert (await card_of(api, robe))["originals"] is False
    # another store's registered original never makes my photo "original"
    thief = await open_store(session, signup, verified_stores, name="Best Deals")
    copy = await make_product(session, thief.profile.id, thief.user_id, name="Robe copiée")
    copied = Image(source="store_photo", status="indexed", profile_id=thief.profile.id, sha256=sha)
    session.add(copied)
    await session.commit()
    await add_photo(session, copy, thief.user_id, image_id=copied.id)
    assert (await card_of(api, copy))["originals"] is False
    # no photo, no claim
    bare = await make_product(session, chic.profile.id, chic.user_id, name="Sans photo")
    assert (await card_of(api, bare))["originals"] is False


async def test_buyers_photos_are_the_checked_ones(api, session, signup, chic):
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    _, nadia = await buyer(session, signup)
    order = await finished(session, chic, nadia, robe)

    async def picture() -> Media:
        m = Media(
            uploader_user_id=nadia,
            storage_key=f"media/{uuid.uuid4()}.jpg",
            thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
            mime="image/jpeg",
            size_bytes=1000,
            status="ready",
        )
        session.add(m)
        await session.flush()
        return m

    checked, waiting = await picture(), await picture()
    session.add(
        StoreRating(
            profile_id=chic.profile.id,
            rater_user_id=nadia,
            proof_type="order",
            order_id=order.id,
            stars=5,
            as_described=True,
            comment="Comme annoncé.",
            status="published",
            photos=[
                {"media_id": str(checked.id), "checked": True, "hidden": False},
                {"media_id": str(waiting.id), "checked": False, "hidden": False},
            ],
        )
    )
    await session.commit()
    photos = (await window(api, robe))["buyer_photos"]
    assert len(photos) == 1
    assert photos[0]["url"] and photos[0]["as_described"] is True
    assert photos[0]["author"] == (await session.get(User, nadia)).nickname
    assert photos[0]["received_on"] is not None
    other = await make_product(session, chic.profile.id, chic.user_id, name="Autre")
    assert (await window(api, other))["buyer_photos"] == []


# ---------- filters ----------


async def test_options_and_sheet_lines_filter(api, session, chic):
    phone = await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Galaxy A54",
        category="electronics",
        type_code=None,
        axes=("storage",),
        stock={("128",): 2, ("256",): 0},
        facts=[{"field": "brand", "label": "Marque", "value": "Samsung"}],
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Redmi 12",
        category="electronics",
        type_code=None,
        axes=("storage",),
        stock={("256",): 3},
        facts=[{"field": "brand", "label": "Marque", "value": "Xiaomi"}],
    )

    async def names(**params):
        return sorted(c["name"] for c in await listing(api, **params))

    assert await names(option="storage:128") == ["Galaxy A54"]
    assert await names(option="storage:256") == ["Redmi 12"]  # 256 Go of the Galaxy: sold out
    assert await names(fact="brand:  SAMSUNG ") == ["Galaxy A54"]  # any case, spaces around
    assert await names(fact=["brand:samsung", "brand:xiaomi"]) == []  # every line must match
    r = await api.get(f"{API}/market/search", params={"q": "galaxy", "fact": "brand:samsung"})
    assert [c["name"] for c in r.json()["products"]["items"]] == [phone.name]
    for bad, expected in [
        ({"option": "storage"}, "invalid_filter"),
        ({"option": "nope:1"}, "unknown_option"),
        ({"fact": "nope:x"}, "unknown_field"),
    ]:
        r = await api.get(f"{API}/market/products", params=bad)
        assert r.status_code == 422 and code(r) == expected, r.text


async def test_delivered_to_me_and_within_48_hours(api, session, signup, verified_stores, chic):
    # Chic: a flat plan (every governorate, 2 days). Dar: per governorate (Sfax in 4 days only).
    dar = await open_store(session, signup, verified_stores, name="Dar Rayhana", delivery=False)
    session.add(
        StoreDelivery(
            profile_id=dar.profile.id,
            ships_from_code="sfax",
            mode_codes=["carrier"],
            fee_plan_code="per_governorate",
            default_delay_days=1,
        )
    )
    session.add_all(
        [
            StoreDeliveryZone(
                profile_id=dar.profile.id,
                governorate_code="sfax",
                served=True,
                fee=Decimal("8.000"),
                delay_days=4,
            ),
            StoreDeliveryZone(profile_id=dar.profile.id, governorate_code="tunis", served=False),
        ]
    )
    await session.commit()
    await make_product(session, chic.profile.id, chic.user_id, name="Robe")
    await make_product(session, dar.profile.id, dar.user_id, name="Couffin")
    await make_product(
        session, chic.profile.id, chic.user_id, name="Table", excluded_governorates=["sfax"]
    )

    async def names(**params):
        return sorted(c["name"] for c in await listing(api, **params))

    assert await names(governorate="sfax") == ["Couffin", "Robe", "Table"]  # nothing hidden
    assert await names(governorate="sfax", delivers="true") == ["Couffin", "Robe"]
    assert await names(governorate="sfax", fast="true") == ["Robe"]  # 4 days for the couffin
    assert await names(governorate="tunis", delivers="true") == ["Robe", "Table"]
    r = await api.get(f"{API}/market/products", params={"delivers": "true"})
    assert r.status_code == 422 and code(r) == "governorate_required"
    # the reader's own governorate is used when she kept one
    headers, _ = await buyer(session, signup)
    await api.put(f"{API}/me/market/governorate", json={"code": "sfax"}, headers=headers)
    assert sorted(c["name"] for c in await listing(api, headers, fast="true")) == ["Robe"]


async def test_the_filter_rows_of_a_category(api, session, chic):
    for name, storage, brand in [
        ("Galaxy", "128", "Samsung"),
        ("Galaxy bis", "128", "samsung"),
        ("Redmi", "64", "Xiaomi"),
    ]:
        await make_product(
            session,
            chic.profile.id,
            chic.user_id,
            name=name,
            category="electronics",
            type_code=None,
            axes=("storage",),
            stock={(storage,): 1, ("512",): 0},
            facts=[{"field": "brand", "label": "Marque", "value": brand}],
        )
    r = await api.get(f"{API}/market/facets", params={"category": "electronics"})
    assert r.status_code == 200, r.text
    out = r.json()
    storage = next(o for o in out["options"] if o["code"] == "storage")
    assert [v["code"] for v in storage["values"]] == ["64", "128"]  # in stock only, in order
    assert storage["values"][0]["name"]["fr"] == "64 Go"
    brand = next(f for f in out["facts"] if f["code"] == "brand")
    assert brand["values"] == ["Samsung", "Xiaomi"]  # one value per spelling, the most common
    assert brand["name"]["fr"] == "Marque"
    empty = (await api.get(f"{API}/market/facets")).json()
    assert empty == {"category": None, "options": [], "facts": []}


async def test_a_saved_search_keeps_the_other_filters(api, session, signup, chic):
    await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    headers, _ = await buyer(session, signup)
    r = await api.post(
        f"{API}/me/saved/searches",
        json={
            "query": {
                "q": "robe",
                "size": "M",
                "condition": "new",
                "in_stock": True,
                "option": ["size_clothes:m"],
            }
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    query = r.json()["query"]
    assert query["size"] == "m" and query["condition"] == "new" and query["in_stock"] is True
    assert query["option"] == ["size_clothes:m"]
    assert r.json()["last_count"] == 1
    # a search with only a filter is not empty
    r = await api.post(
        f"{API}/me/saved/searches", json={"query": {"colour": "beige"}}, headers=headers
    )
    assert r.status_code == 201, r.text
    r = await api.post(
        f"{API}/me/saved/searches", json={"query": {"option": ["nope:1"]}}, headers=headers
    )
    assert r.status_code == 422 and code(r) == "unknown_option"


async def test_the_answers_while_typing_are_not_logged(api, session, chic):
    """`typeahead`: half-typed words never reach the stores' "La demande"."""
    await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    before = await session.scalar(select(func.count()).select_from(MarketSearchLog))
    r = await api.get(f"{API}/market/search", params={"q": "rob", "typeahead": "true"})
    assert r.status_code == 200, r.text
    assert await session.scalar(select(func.count()).select_from(MarketSearchLog)) == before
    r = await api.get(f"{API}/market/search", params={"q": "robe"})
    assert r.status_code == 200, r.text
    assert await session.scalar(select(func.count()).select_from(MarketSearchLog)) == before + 1


async def test_an_order_without_an_answer_counts_nothing(api, session, signup, chic):
    """A received order whose answer is not shown yet (`outcome_shown_at` empty) is not counted."""
    robe = await make_product(
        session, chic.profile.id, chic.user_id, name="Robe", stock={("beige", "m"): 9}
    )
    for _ in range(3):
        order = await finished(session, chic, (await buyer(session, signup))[1], robe)
        await session.refresh(order)
        order.outcome_shown_at = None
    await session.commit()
    assert (await card_of(api, robe))["as_pictured"]["available"] is False
