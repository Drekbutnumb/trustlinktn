"""A store with something in every place of its inbox (section 9c, part J): an order conversation, a
private question, a public question, a public comment and a review, each from another invented
buyer, newest last. Another store has the same kinds of things and must never show."""

import uuid
from dataclasses import dataclass

from sqlalchemy import update

from app.models.catalogue import Product
from app.models.users import User
from tests.db.catalogue_factory import make_product
from tests.db.conversations_world import (
    API,
    Talk,
    make_talk,
    open_conversation,
    order_of,
)
from tests.db.market_world import Shop, buyer, open_store
from tests.db.store_page_world import finished_order, rate

__all__ = [
    "API",
    "Person",
    "World",
    "make_other_store",
    "make_world",
    "nick",
    "post_comment",
    "set_language",
]


@dataclass
class Person:
    headers: dict[str, str]
    user_id: uuid.UUID


@dataclass
class World:
    talk: Talk
    shop: Shop
    dress: Product
    skirt: Product
    amira: Person  # the order conversation
    salma: Person  # the private question
    rim: Person  # the public question
    hedi: Person  # the public comment
    nour: Person  # the review
    keys: dict[str, str]  # order, private, question, comment, review


async def nick(session, user_id) -> str:
    return (await session.get_one(User, user_id)).nickname


async def set_language(session, user_id, language: str) -> None:
    await session.execute(update(User).where(User.id == user_id).values(language=language))
    await session.commit()


async def post_comment(api, person: Person, product, body: str, kind="comment", parent_id=None):
    """A public comment or question under a product, through the API."""
    payload = {"body": body, "kind": kind, **({"parent_id": str(parent_id)} if parent_id else {})}
    r = await api.post(
        f"{API}/market/products/{product.id}/comments", json=payload, headers=person.headers
    )
    assert r.status_code == 201, r.text
    return r.json()


async def make_world(session, signup, verified_stores, api) -> World:
    talk = await make_talk(session, signup, verified_stores)
    shop = talk.shop
    await set_language(session, shop.user_id, "fr")
    skirt = await make_product(
        session, shop.profile.id, shop.user_id, name="Jupe plissée kaki", price="59.000"
    )
    people = {}
    for name in ("salma", "rim", "hedi", "nour"):
        headers, user_id = await buyer(session, signup)
        people[name] = Person(headers, user_id)
    amira = Person(talk.headers, talk.user_id)

    # oldest first: the review, the comment, the public question, the private question, the order
    order = await finished_order(session, shop, people["nour"].user_id, talk.product)
    rating = await rate(
        session,
        shop,
        people["nour"].user_id,
        order=order,
        comment="Belle robe, un peu plus claire que sur la photo.",
        marks=(4, 4, 4, 4),
        stars=4,
        as_described=False,
    )
    comment = await post_comment(
        api, people["hedi"], skirt, "La taille S correspond à du 36 ?", "comment"
    )
    question = await post_comment(
        api, people["rim"], talk.product, "Livraison à Gabès possible ? Combien ?", "question"
    )
    private = await open_conversation(
        api,
        people["salma"].headers,
        product_id=str(talk.product.id),
        body="Bonjour, la robe existe en XL ?",
    )
    placed = await order_of(session, talk)
    ordered = await open_conversation(
        api, amira.headers, order_id=str(placed.id), body="Le livreur peut passer après 17 h ?"
    )
    keys = {
        "order": f"conversation:{ordered['id']}",
        "private": f"conversation:{private['id']}",
        "question": f"comment:{question['id']}",
        "comment": f"comment:{comment['id']}",
        "review": f"review:{rating.id}",
    }
    return World(talk, shop, talk.product, skirt, amira, **people, keys=keys)  # type: ignore[arg-type]


async def make_other_store(session, signup, verified_stores, api, buyers: list[Person]) -> dict:
    """Another store with an order conversation, a comment and a review: none may show in
    `world`'s inbox. Returns its headers and its keys."""
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    product = await make_product(session, other.profile.id, other.user_id, name="Sac cabas")
    asker = buyers[0]
    comment = await post_comment(api, asker, product, "Quelle est la taille du sac ?", "question")
    private = await open_conversation(
        api, asker.headers, product_id=str(product.id), body="Il existe en noir ?"
    )
    order = await finished_order(session, other, asker.user_id, product)
    rating = await rate(
        session, other, asker.user_id, order=order, comment="Très bien.", stars=5, as_described=True
    )
    return {
        "shop": other,
        "keys": [
            f"comment:{comment['id']}",
            f"conversation:{private['id']}",
            f"review:{rating.id}",
        ],
    }

