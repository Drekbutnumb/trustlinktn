"""Section 9c, A5 and A6: the Marché's "Suivies" (the products of the stores I follow, newest first:
a filter, never a rank) and the right column (my last product questions, the products I opened)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.models.catalogue import Product, ProductComment, ProductView
from app.models.users import User
from app.services.store_analysis.views import Viewer
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, open_store, relax_limits

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


async def follow(api, headers, shop) -> None:
    r = await api.put(f"{API}/stores/{shop.profile.id}/follow", headers=headers)
    assert r.status_code == 200, r.text


async def names(api, headers=None, **params) -> list[str]:
    r = await api.get(f"{API}/market/products", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return [c["name"] for c in r.json()["items"]]


# ---------- A5: Suivies ----------


async def test_followed_needs_a_signed_in_reader(api):
    r = await api.get(f"{API}/market/products", params={"sort": "followed"})
    assert r.status_code == 401 and code(r) == "unauthorized"
    # the other sorts still need no account
    assert (await api.get(f"{API}/market/products", params={"sort": "newest"})).status_code == 200


async def test_followed_lists_the_products_of_the_stores_i_follow_newest_first(
    api, session, signup, verified_stores
):
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    mode = await open_store(session, signup, verified_stores, name="Mode Sfax")
    third = await open_store(session, signup, verified_stores, name="Autre Boutique")
    now = datetime.now(UTC)
    for shop, name, ago in (
        (chic, "Robe ancienne", 5),
        (mode, "Chemise du milieu", 3),
        (third, "Sac jamais suivi", 2),
        (chic, "Robe récente", 1),
        (mode, "Jupe nouvelle", 0),
    ):
        product = await make_product(session, shop.profile.id, shop.user_id, name=name)
        await session.execute(
            update(Product)
            .where(Product.id == product.id)
            .values(published_at=now - timedelta(days=ago, hours=1))
        )
    await session.commit()
    headers, _ = await buyer(session, signup)

    # follows nobody: nothing
    assert await names(api, headers, sort="followed") == []

    await follow(api, headers, chic)
    assert await names(api, headers, sort="followed") == ["Robe récente", "Robe ancienne"]
    await follow(api, headers, mode)
    assert await names(api, headers, sort="followed") == [
        "Jupe nouvelle",
        "Robe récente",
        "Chemise du milieu",
        "Robe ancienne",
    ]
    # the neutral sorts do not move: every store, whoever I follow
    assert len(await names(api, headers)) == 5
    assert await names(api, headers, sort="newest") == await names(api, headers)

    # the filters still apply, and the pages follow the same order
    assert await names(api, headers, sort="followed", price_max="10") == []
    first = await api.get(
        f"{API}/market/products", params={"sort": "followed", "limit": 3}, headers=headers
    )
    page = first.json()
    assert [c["name"] for c in page["items"]] == [
        "Jupe nouvelle",
        "Robe récente",
        "Chemise du milieu",
    ]
    second = await api.get(
        f"{API}/market/products",
        params={"sort": "followed", "limit": 3, "cursor": page["next_cursor"]},
        headers=headers,
    )
    assert [c["name"] for c in second.json()["items"]] == ["Robe ancienne"]
    assert second.json()["next_cursor"] is None

    # unfollowing takes the store out
    r = await api.delete(f"{API}/stores/{mode.profile.id}/follow", headers=headers)
    assert r.status_code == 200
    assert await names(api, headers, sort="followed") == ["Robe récente", "Robe ancienne"]


async def test_followed_never_lists_what_the_marche_does_not_show(
    api, session, signup, verified_stores
):
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    await make_product(session, chic.profile.id, chic.user_id, name="Visible")
    await make_product(session, chic.profile.id, chic.user_id, name="Brouillon", status="draft")
    headers, _ = await buyer(session, signup)
    await follow(api, headers, chic)
    assert await names(api, headers, sort="followed") == ["Visible"]


async def test_the_search_takes_followed_too(api, session, signup, verified_stores):
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    await make_product(session, chic.profile.id, chic.user_id, name="Robe lin suivie")
    await make_product(session, other.profile.id, other.user_id, name="Robe lin autre")
    headers, _ = await buyer(session, signup)
    await follow(api, headers, chic)
    r = await api.get(
        f"{API}/market/search", params={"q": "robe", "sort": "followed"}, headers=headers
    )
    assert r.status_code == 200, r.text
    assert [c["name"] for c in r.json()["products"]["items"]] == ["Robe lin suivie"]
    r = await api.get(f"{API}/market/search", params={"q": "robe", "sort": "followed"})
    assert r.status_code == 401


# ---------- A6: the right column ----------


async def ask(api, headers, product, text: str, **extra) -> dict:
    r = await api.post(
        f"{API}/market/products/{product.id}/comments",
        json={"body": text, "kind": "question", **extra},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return r.json()


async def test_the_side_needs_a_signed_in_reader(api):
    r = await api.get(f"{API}/me/market/side")
    assert r.status_code == 401


async def test_a_reader_with_no_history_has_an_empty_side(api, session, signup):
    headers, _ = await buyer(session, signup)
    r = await api.get(f"{API}/me/market/side", headers=headers)
    assert r.status_code == 200 and r.json() == {"questions": [], "recent": []}


async def test_the_side_lists_my_last_five_questions_and_whether_they_were_answered(
    api, session, signup, verified_stores
):
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    products = [
        await make_product(session, chic.profile.id, chic.user_id, name=f"Robe {i}")
        for i in range(7)
    ]
    amira, _ = await buyer(session, signup)
    leila, _ = await buyer(session, signup)
    asked = []
    for i, product in enumerate(products[:6]):
        asked.append(await ask(api, amira, product, f"Question {i} sur cette robe ?"))
    # the store answers the second one (as the store); a comment of a buyer is not an answer
    r = await api.post(
        f"{API}/market/products/{products[1].id}/comments",
        json={"body": "Oui, elle taille normalement.", "parent_id": asked[1]["id"]},
        headers=chic.headers,
    )
    assert r.status_code == 201, r.text
    await api.post(
        f"{API}/market/products/{products[2].id}/comments",
        json={"body": "Moi aussi je me le demande", "parent_id": asked[2]["id"]},
        headers=leila,
    )
    # not mine, not a question: left out
    await ask(api, leila, products[6], "Une question de Leila")
    r = await api.post(
        f"{API}/market/products/{products[6].id}/comments",
        json={"body": "Un simple commentaire", "kind": "comment"},
        headers=amira,
    )
    assert r.status_code == 201
    # the writing times go in order (the service stamps them close together)
    for i, question in enumerate(asked):
        await session.execute(
            update(ProductComment)
            .where(ProductComment.id == uuid.UUID(question["id"]))
            .values(created_at=datetime.now(UTC) - timedelta(hours=10 - i))
        )
    await session.commit()

    out = (await api.get(f"{API}/me/market/side", headers=amira)).json()
    questions = out["questions"]
    assert [q["product"]["name"] for q in questions] == [f"Robe {i}" for i in (5, 4, 3, 2, 1)]
    assert [q["answered"] for q in questions] == [False, False, False, False, True]
    first = questions[0]
    assert first["product"]["store"] == {"name": "Chic Store", "slug": "chic-store"}
    assert first["product"]["id"] == str(products[5].id) and first["asked_at"]
    assert out["recent"] == []
    # her words only: Leila sees her own question and nothing of Amira's
    other = (await api.get(f"{API}/me/market/side", headers=leila)).json()
    assert [q["product"]["name"] for q in other["questions"]] == ["Robe 6"]


async def test_a_question_under_a_product_the_marche_no_longer_shows_is_left_out(
    api, session, signup, verified_stores
):
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    jupe = await make_product(session, chic.profile.id, chic.user_id, name="Jupe plissée")
    amira, _ = await buyer(session, signup)
    removed = await ask(api, amira, robe, "Elle est doublée ?")
    await ask(api, amira, jupe, "Quelle longueur ?")
    # a question she deleted is gone; so is a product taken off the Marché
    r = await api.delete(f"{API}/market/comments/{removed['id']}", headers=amira)
    assert r.status_code == 204
    out = (await api.get(f"{API}/me/market/side", headers=amira)).json()
    assert [q["product"]["name"] for q in out["questions"]] == ["Jupe plissée"]
    await session.execute(update(Product).where(Product.id == jupe.id).values(status="paused"))
    await session.commit()
    out = (await api.get(f"{API}/me/market/side", headers=amira)).json()
    assert out["questions"] == []


async def view(session, product, key: str, *, opened: bool, ago: timedelta) -> None:
    session.add(
        ProductView(
            product_id=product.id,
            store_profile_id=product.profile_id,
            viewer_key=key,
            place="market_feed",
            opened=opened,
            created_at=datetime.now(UTC) - ago,
        )
    )


async def test_the_side_lists_the_last_eight_distinct_products_i_opened(
    api, session, signup, verified_stores
):
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    products = [
        await make_product(session, chic.profile.id, chic.user_id, name=f"Robe {i}")
        for i in range(10)
    ]
    draft = await make_product(
        session, chic.profile.id, chic.user_id, name="Brouillon", status="draft"
    )
    amira, amira_id = await buyer(session, signup)
    leila, leila_id = await buyer(session, signup)
    mine = Viewer(await session.get(User, amira_id), None, "", "").key()
    hers = Viewer(await session.get(User, leila_id), None, "", "").key()

    # robe 0 is the oldest and robe 9 the newest; robe 3 is opened twice (the later time counts)
    for i, product in enumerate(products):
        await view(session, product, mine, opened=True, ago=timedelta(hours=20 - i))
    await view(session, products[3], mine, opened=True, ago=timedelta(minutes=5))
    # only seen, never opened: not in the list; another reader's opening is not mine
    await view(session, draft, mine, opened=True, ago=timedelta(minutes=1))  # not published
    await view(session, products[0], hers, opened=True, ago=timedelta(minutes=2))
    await session.commit()

    out = (await api.get(f"{API}/me/market/side", headers=amira)).json()
    shown = [c["name"] for c in out["recent"]]
    assert shown == [
        "Robe 3",  # opened again just now
        "Robe 9",
        "Robe 8",
        "Robe 7",
        "Robe 6",
        "Robe 5",
        "Robe 4",
        "Robe 2",
    ]
    # they are full cards: the price, the store, the terms
    card = out["recent"][0]
    assert card["price"] == "89.000" and card["store"]["name"] == "Chic Store"
    assert card["terms"]["preparation"]["code"] == "h24" and "excerpt" in card
    # Leila opened one product, once: hers alone
    other = (await api.get(f"{API}/me/market/side", headers=leila)).json()
    assert [c["name"] for c in other["recent"]] == ["Robe 0"]


async def test_a_view_that_was_only_seen_is_not_an_opening_and_the_recorder_feeds_the_side(
    api, session, signup, verified_stores
):
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin")
    jupe = await make_product(session, chic.profile.id, chic.user_id, name="Jupe plissée")
    amira, _ = await buyer(session, signup)
    # the feed showed both, she opened the robe (what the web app sends)
    r = await api.post(
        f"{API}/market/views",
        json={
            "place": "market_feed",
            "product_ids": [str(robe.id), str(jupe.id)],
            "opened_id": str(robe.id),
        },
        headers=amira,
    )
    assert r.status_code == 204, r.text
    out = (await api.get(f"{API}/me/market/side", headers=amira)).json()
    assert [c["name"] for c in out["recent"]] == ["Robe lin"]
