"""The Marché's search (CAT-7): words become filters, a word finds the products that carry it as a
hashtag (any spelling, never a part of another word), the stores that carry it as a shop hashtag,
and a photo finds the same photo in the image index."""

import io
import uuid
from decimal import Decimal

import httpx
import pytest
from PIL import Image as PILImage
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.community import Media
from app.models.images import Image
from app.models.stores import StoreDetails
from app.models.system import Setting
from app.services.catalogue.search import Vocab, _norm, parse_query
from tests.db.catalogue_factory import make_product
from tests.db.market_world import (
    API,
    buyer,
    code,
    names,
    open_store,
    relax_limits,
)
from tests.images import make_image

# ---------- reading the words (pure) ----------


def vocab() -> Vocab:
    v = Vocab(stop={_norm(w) for w in ("de", "en", "pour", "la", "le", "dt")})
    for name, c in {"s": "s", "m": "m", "l": "l", "xl": "xl", "xxl": "xxl", "42": "42"}.items():
        v.sizes[_norm(name)] = c
    for name, c in {
        "rouge": "red",
        "red": "red",
        "a7mar": "red",
        "أحمر": "red",
        "beige": "beige",
        "bleu marine": "navy",
        "bleu": "blue",
        "noir": "black",
    }.items():
        v.colours[_norm(name)] = c
    for name, c in {"beauté": "beauty", "beauty": "beauty", "fashion": "fashion"}.items():
        v.categories[_norm(name)] = c
    return v


@pytest.mark.parametrize(
    "q",
    [
        "moins de 100",
        "< 100",
        "<100",
        "taht 100",
        "ta7t 100",
        "under 100",
        "max 100",
        "jusqu'à 100",
        "أقل من 100",
        "moins de 100 dt",
        "MOINS DE 100",
    ],
)
def test_a_price_ceiling_in_every_spelling(q):
    u = parse_query(q, vocab()).understood
    assert u.price_max == Decimal("100") and u.price_min is None
    assert u.words == []


@pytest.mark.parametrize(
    "q", ["plus de 50", "à partir de 50", "a partir de 50", "> 50", "au moins 50", "foug 50"]
)
def test_a_price_floor(q):
    u = parse_query(q, vocab()).understood
    assert u.price_min == Decimal("50") and u.price_max is None


def test_a_range_a_budget_and_a_decimal_price():
    u = parse_query("entre 50 et 100", vocab()).understood
    assert (u.price_min, u.price_max) == (Decimal("50"), Decimal("100"))
    u = parse_query("entre 100 et 50", vocab()).understood
    assert (u.price_min, u.price_max) == (Decimal("50"), Decimal("100"))  # the other way round
    u = parse_query("robe 80 dt", vocab()).understood
    assert u.price_max == Decimal("80") and u.words == ["robe"]
    assert parse_query("moins de 99,5", vocab()).understood.price_max == Decimal("99.5")


def test_sizes_after_a_marker_or_bare_when_unambiguous():
    assert parse_query("robe taille M", vocab()).understood.size == "m"
    assert parse_query("pointure 42", vocab()).understood.size == "42"
    assert parse_query("size XL", vocab()).understood.size == "xl"
    u = parse_query("robe xl", vocab()).understood
    assert u.size == "xl" and u.words == ["robe"]
    # A lone "m" is no size without its marker (it could be anything).
    u = parse_query("vitamine m", vocab()).understood
    assert u.size is None and u.words == ["vitamine", "m"]


def test_colours_and_categories_in_derja_and_arabic():
    for q in ("robe rouge", "robe a7mar", "robe أحمر", "red robe"):
        parsed = parse_query(q, vocab())
        assert parsed.understood.colour == "red", q
        assert parsed.understood.words == ["robe"]
        assert any(w.colour == "red" for w in parsed.words)  # the colour word stays a word too
    assert (
        parse_query("robe bleu marine", vocab()).understood.colour == "navy"
    )  # two words, one name
    u = parse_query("beauté", vocab()).understood
    assert u.category == "beauty" and u.words == []


def test_every_other_word_gets_its_hashtag_key():
    parsed = parse_query("kattan كتان lin lina", vocab())
    assert [w.key for w in parsed.words] == ["lin", "lin", "lin", "lina"]  # spellings meet
    assert parsed.understood.words == ["kattan", "كتان", "lin", "lina"]


def test_the_whole_sentence_at_once():
    u = parse_query("robe en lin beige taille m moins de 100 dt", vocab()).understood
    assert u.price_max == Decimal("100") and u.size == "m" and u.colour == "beige"
    assert u.words == ["robe", "lin"]  # stop words are dropped, "beige" is the colour


def test_elisions_stop_words_and_limits():
    u = parse_query("la robe de l'été", vocab()).understood
    assert u.words == ["robe", "été"]
    assert parse_query("   ", vocab()).words == []
    assert len(parse_query(" ".join(f"mot{i}" for i in range(30)), vocab()).words) == 8


# ---------- searching ----------


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def market(session, signup, verified_stores):
    chic = await open_store(
        session, signup, verified_stores, name="Chic Store", hashtags=["lin", "tunis"]
    )
    lina = await open_store(
        session, signup, verified_stores, name="Maison Lina", hashtags=["linalia", "sac"]
    )
    rayhana = await open_store(
        session, signup, verified_stores, name="Dar Rayhana", hashtags=["kattan"], store_type="make"
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Robe lin beige",
        description="Coupe droite, cousue à Sfax.",
        price="89.000",
        hashtags=["lin", "robe"],
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Chemise blanche",
        description="Tissu en lin lavé, col classique.",
        price="65.000",
        hashtags=["chemise"],
        stock={("white", "m"): 2, ("white", "xl"): 0},
    )
    await make_product(
        session,
        lina.profile.id,
        lina.user_id,
        name="Table Maison Lina",
        description="Bois massif.",
        category="home",
        type_code="table",
        price="240.000",
        hashtags=["lina", "maison"],
        axes=(),
        stock={(): 3},
    )
    await make_product(
        session,
        lina.profile.id,
        lina.user_id,
        name="Sac paille",
        description="Tressé à la main.",
        price="48.000",
        hashtags=["sac", "paille"],
        axes=("colour",),
        stock={("camel",): 5},
    )
    await make_product(
        session,
        rayhana.profile.id,
        rayhana.user_id,
        name="Eau de rose",
        description="Notes de jasmin.",
        category="beauty",
        type_code="perfume",
        price="59.000",
        hashtags=["parfum"],
        axes=(),
        stock={(): 4},
    )
    return chic, lina, rayhana


async def search(api, q, headers=None, **params):
    r = await api.get(f"{API}/market/search", params={"q": q, **params}, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


async def test_a_word_finds_the_products_that_carry_it_as_a_hashtag(api, market):
    out = await search(api, "lin")
    # The hashtag, and a word of the description: both. Never "Maison Lina" (another word).
    assert sorted(names(out["products"])) == ["Chemise blanche", "Robe lin beige"]
    assert out["understood"]["hashtags"] == ["lin"] and out["understood"]["words"] == ["lin"]
    # Any spelling of the hashtag gives the same results.
    for spelling in ("kattan", "كتان", "LIN", "#lin"):
        assert sorted(names((await search(api, spelling))["products"])) == [
            "Chemise blanche",
            "Robe lin beige",
        ], spelling
    assert names((await search(api, "lina"))["products"]) == ["Table Maison Lina"]


async def test_the_search_says_which_stores_carry_the_word_as_a_shop_hashtag(api, market):
    out = await search(api, "lin")
    assert [s["name"] for s in out["stores"]] == ["Chic Store", "Dar Rayhana"]  # kattan = lin
    assert out["stores"][0]["slug"] == "chic-store"
    assert set(out["stores"][0]) == {"profile_id", "name", "slug"}
    assert [s["name"] for s in (await search(api, "linalia"))["stores"]] == ["Maison Lina"]
    assert (await search(api, "robe"))["stores"] == []


async def test_a_closed_store_is_not_listed_and_a_paused_one_still_is(api, session, market):
    _, _, rayhana = market
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == rayhana.profile.id)
        .values(status="paused")
    )
    await session.commit()
    assert [s["name"] for s in (await search(api, "lin"))["stores"]] == [
        "Chic Store",
        "Dar Rayhana",
    ]
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == rayhana.profile.id)
        .values(status="closed")
    )
    await session.commit()
    assert [s["name"] for s in (await search(api, "lin"))["stores"]] == ["Chic Store"]


async def test_every_word_must_match(api, market):
    assert names((await search(api, "robe lin"))["products"]) == ["Robe lin beige"]
    assert (await search(api, "robe sac"))["products"]["items"] == []
    assert (await search(api, "licorne"))["products"]["items"] == []


async def test_words_become_filters(api, market):
    out = await search(api, "lin moins de 70")
    assert names(out["products"]) == ["Chemise blanche"]
    assert out["understood"]["price_max"] == "70.000"
    out = await search(api, "chemise taille m")
    assert names(out["products"]) == ["Chemise blanche"] and out["understood"]["size"] == "m"
    assert (await search(api, "chemise taille xl"))["products"]["items"] == []  # XL is sold out
    out = await search(api, "sac chameau")
    assert out["products"]["items"] == []  # "chameau" is no colour and no word of any product
    out = await search(api, "sac camel")
    assert names(out["products"]) == ["Sac paille"] and out["understood"]["colour"] == "camel"
    out = await search(api, "plus de 200")
    assert names(out["products"]) == ["Table Maison Lina"]


async def test_a_category_word_matches_the_category_or_the_word(api, market):
    out = await search(api, "beauté")
    assert out["understood"]["category"] == "beauty"
    assert names(out["products"]) == ["Eau de rose"]
    # "parfum" is a hashtag (Arabizi 3otr too), not a category word.
    assert names((await search(api, "3otr"))["products"]) == ["Eau de rose"]


async def test_filters_beside_the_words_win(api, market):
    out = await search(api, "robe plus de 10", category="fashion", price_max="80")
    assert out["products"]["items"] == []  # 89 > 80: the explicit ceiling holds
    out = await search(api, "robe", category="fashion", price_max="100")
    assert names(out["products"]) == ["Robe lin beige"]


async def test_results_are_in_pages_and_never_ranked(api, session, market):
    chic, *_ = market
    for i in range(5):
        await make_product(
            session,
            chic.profile.id,
            chic.user_id,
            name=f"Lin {i}",
            hashtags=["lin"],
            price="50.000",
        )
    seen, cursor = [], None
    for _ in range(5):
        out = await search(api, "lin", limit=3, **({"cursor": cursor} if cursor else {}))
        seen += names(out["products"])
        cursor = out["products"]["next_cursor"]
        if cursor is None:
            break
    assert len(seen) == len(set(seen)) == 7
    by_price = names((await search(api, "lin", sort="price_asc"))["products"])
    assert by_price[-1] == "Robe lin beige"  # 89, the most expensive of the seven


async def test_the_search_shows_the_delivery_of_the_readers_governorate(api, market):
    out = await search(api, "robe", governorate="sfax")
    assert out["products"]["items"][0]["delivery"]["total"] == "96.000"
    r = await api.get(f"{API}/market/search", params={"q": ""})
    assert r.status_code == 422  # a search needs words


# ---------- by photo ----------


async def upload(api, headers, data: bytes) -> str:
    r = await api.post(
        f"{API}/media/uploads",
        json={"mime": "image/jpeg", "size_bytes": len(data)},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    r = await api.post(f"{API}/media/{ticket['media']['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    return ticket["media"]["id"]


async def test_a_photo_finds_the_same_photo_in_the_index(api, session, signup, market):
    chic, _, _ = market
    robe = await session.scalar(select(Product).where(Product.name == "Robe lin beige"))
    photo = make_image(seed=11)
    # The store's catalogue put this photo on the product and in the image index.
    stored = await upload(api, chic.headers, photo)
    media = await session.get(Media, uuid.UUID(stored), populate_existing=True)
    image = Image(
        source="store_photo",
        status="indexed",
        profile_id=chic.profile.id,
        sha256=media.sha256,
        phash=media.phash,
        storage_key=media.thumb_key,
    )
    session.add(image)
    await session.flush()
    media.product_id, media.image_id = robe.id, image.id
    await session.commit()

    headers, _ = await buyer(session, signup)
    mine = await upload(api, headers, photo)  # the same picture
    r = await api.post(f"{API}/market/search/photo", json={"media_id": mine}, headers=headers)
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert [i["product"]["name"] for i in items] == ["Robe lin beige"]
    assert items[0]["match"] == "identical"
    assert items[0]["product"]["store"]["name"] == "Chic Store"

    # The same photo resized and recompressed is the same photo, not the same file.
    small = PILImage.open(io.BytesIO(photo)).resize((160, 120))
    buf = io.BytesIO()
    small.save(buf, format="JPEG", quality=60)
    resized = await upload(api, headers, buf.getvalue())
    r = await api.post(f"{API}/market/search/photo", json={"media_id": resized}, headers=headers)
    assert [(i["match"], i["product"]["name"]) for i in r.json()["items"]] == [
        ("same_photo", "Robe lin beige")
    ]

    # Another picture finds nothing. Asking never adds your picture to the index.
    other = await upload(api, headers, make_image(seed=99))
    r = await api.post(f"{API}/market/search/photo", json={"media_id": other}, headers=headers)
    assert r.status_code == 200 and r.json()["items"] == []
    asked = await session.get(Media, uuid.UUID(mine), populate_existing=True)
    assert asked.image_id is None and asked.product_id is None

    # A product that is no longer on the Marché is not found by its photo.
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    r = await api.post(f"{API}/market/search/photo", json={"media_id": mine}, headers=headers)
    assert r.json()["items"] == []


async def test_a_photo_search_needs_your_own_picture(api, session, signup, market):
    chic, _, _ = market
    theirs = await upload(api, chic.headers, make_image(seed=5))
    headers, _ = await buyer(session, signup)
    nobody = {"media_id": str(uuid.uuid4())}
    assert (await api.post(f"{API}/market/search/photo", json=nobody)).status_code == 401
    r = await api.post(f"{API}/market/search/photo", json=nobody, headers=headers)
    assert r.status_code == 404 and code(r) == "media_not_found"
    r = await api.post(f"{API}/market/search/photo", json={"media_id": theirs}, headers=headers)
    assert r.status_code == 404 and code(r) == "media_not_found"  # someone else's picture


async def test_a_phone_number_is_never_searched(api, market):
    for q in ("22 123 456", "robe 98100200", "+216 22 123 456"):
        r = await api.get(f"{API}/market/search", params={"q": q})
        assert r.status_code == 422 and code(r) == "phone_number_not_allowed", q
    assert (await api.get(f"{API}/market/search", params={"q": "robe 2024"})).status_code == 200


async def test_searches_are_rate_limited_per_reader(api, session, signup, market):
    session.add(Setting(key="search_per_minute", value=3))
    await session.commit()
    headers, _ = await buyer(session, signup)
    for _ in range(3):
        assert (
            await api.get(f"{API}/market/search", params={"q": "lin"}, headers=headers)
        ).status_code == 200
    r = await api.get(f"{API}/market/search", params={"q": "lin"}, headers=headers)
    assert r.status_code == 429 and r.json()["error"]["retry_after_seconds"] > 0
    # Another reader, and the signed-out one, have their own count.
    other, _ = await buyer(session, signup)
    assert (
        await api.get(f"{API}/market/search", params={"q": "lin"}, headers=other)
    ).status_code == 200
    assert (await api.get(f"{API}/market/search", params={"q": "lin"})).status_code == 200
