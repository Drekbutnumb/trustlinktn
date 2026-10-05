"""A store page to test against (section 8a, SPG-1…6): an open verified store with its details and
delivery (tests/db/market_world.py), products, finished orders, ratings, posts and a public dispute.

Rows are written directly where the real flow is not what a test is about (a finished order, a
rating, a post); a public dispute goes through the real claim flow and a moderator's approval, since
what the public sees is the one projection of section 2. People and stores are invented.
"""

import itertools
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, update

from app.models.commerce import Order, OrderLine, StoreRating
from app.models.community import Comment, Community, Post, PostView, Reaction
from app.models.users import User
from tests.db.market_world import API, buyer, open_store
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import staff

__all__ = [
    "API",
    "buyer",
    "community",
    "finished_order",
    "make_post",
    "moderator",
    "open_store",
    "public_dispute",
    "rate",
    "react",
    "store_reply",
]

_REFS = itertools.count(1)
_MOD_PHONES = itertools.count(6100000)


async def finished_order(
    session,
    shop,
    buyer_id: uuid.UUID,
    product=None,
    *,
    received_ago: timedelta = timedelta(days=2),
    took_ago: timedelta | None = None,
    as_pictured: bool | None = None,
    shown: bool = False,
    store_went_well: bool | None = None,
    status: str = "delivered",
    not_received: bool = False,
    **fields,
) -> Order:
    """An order of the shop the buyer received: delivered, `buyer_received_at` `received_ago` ago.
    `took_ago`: when the store took it (default: two days before the parcel arrived).
    `as_pictured` is the buyer's answer; `shown`: both sides' answers show (`outcome_shown_at`)."""
    now = datetime.now(UTC)
    received = now - received_ago
    took = now - took_ago if took_ago is not None else received - timedelta(days=2)
    ident = await session.scalar(select(User.phone_identifier_id).where(User.id == buyer_id))
    row = dict(
        reference=f"ORD-T{next(_REFS):05d}",
        store_profile_id=shop.profile.id,
        seller_user_id=shop.user_id,
        buyer_identifier_id=ident,
        buyer_user_id=buyer_id,
        buyer_confirmed_at=took,
        items=[],
        total=Decimal("96.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source="market",
        status=status,
        created_at=took - timedelta(hours=3),
        confirmed_at=took,
        shipped_at=took + timedelta(hours=20),
        delivered_at=received - timedelta(hours=1),
        buyer_received_at=received,
        buyer_not_received_at=received if not_received else None,
        as_pictured=as_pictured,
        as_pictured_at=received if as_pictured is not None else None,
        store_went_well=store_went_well,
        outcome_shown_at=received if shown else None,
    )
    order = Order(**{**row, **fields})
    session.add(order)
    await session.flush()
    if product is not None:
        session.add(
            OrderLine(
                order_id=order.id,
                product_id=product.id,
                name=product.name,
                unit_price=Decimal("89.000"),
                quantity=1,
            )
        )
    await session.commit()
    return order


async def rate(
    session,
    shop,
    rater_id: uuid.UUID,
    *,
    marks=(5, 5, 5, 5),
    comment: str | None = "Reçue comme sur les photos, emballage soigné.",
    order: Order | None = None,
    status: str = "published",
    proof_type: str = "order",
    reply: str | None = None,
    **fields,
) -> StoreRating:
    """A rating of the shop (the four criteria in this order: matches_photos, delivery_time,
    communication, packaging)."""
    a, b, c, d = marks
    rating = StoreRating(
        profile_id=shop.profile.id,
        rater_user_id=rater_id,
        proof_type=proof_type,
        order_id=order.id if order is not None else None,
        matches_photos=a,
        delivery_time=b,
        communication=c,
        packaging=d,
        comment=comment,
        status=status,
        store_reply=reply,
        replied_at=datetime.now(UTC) if reply else None,
        **fields,
    )
    session.add(rating)
    await session.commit()
    return rating


async def community(session, slug: str = "fashion", category: str | None = "fashion", **fields):
    row = Community(slug=slug, name=slug.capitalize(), product_category_code=category, **fields)
    session.add(row)
    await session.commit()
    return row


async def make_post(
    session,
    author_id: uuid.UUID,
    comm: Community,
    *,
    shop=None,
    kind: str = "store_post",
    title: str = "Nouveautés de la semaine",
    ago: timedelta = timedelta(hours=1),
    status: str = "visible",
    **fields,
) -> Post:
    """A post (as the shop when `shop` is given: a store post)."""
    post = Post(
        community_id=comm.id,
        author_user_id=author_id,
        store_profile_id=shop.profile.id if shop is not None else None,
        kind=kind,
        title=title,
        body="Arrivage de lin, tailles M et L.",
        status=status,
        created_at=datetime.now(UTC) - ago,
        last_activity_at=datetime.now(UTC) - ago,
        **fields,
    )
    session.add(post)
    await session.commit()
    return post


async def react(session, user_id: uuid.UUID, post: Post, kind: str = "upvote", counted=True):
    session.add(
        Reaction(user_id=user_id, target_type="post", target_id=post.id, kind=kind, counted=counted)
    )
    await session.commit()


async def read(session, user_id: uuid.UUID, post: Post):
    session.add(PostView(post_id=post.id, user_id=user_id))
    await session.commit()


async def comment_on(
    session, user_id: uuid.UUID, post: Post, body="Belle robe !", status="visible"
):
    session.add(Comment(post_id=post.id, author_user_id=user_id, body=body, depth=0, status=status))
    await session.commit()


async def store_reply(session, rating: StoreRating, text: str) -> None:
    await session.execute(
        update(StoreRating)
        .where(StoreRating.id == rating.id)
        .values(store_reply=text, replied_at=datetime.now(UTC))
    )
    await session.commit()


async def moderator(signup, session) -> dict[str, str]:
    headers, _ = await staff(signup, session, f"2{next(_MOD_PHONES):07d}")
    return headers


async def public_dispute(
    api,
    signup,
    session,
    shop,
    mod: dict[str, str],
    *,
    title: str = "Robe reçue dans une autre couleur",
    reply: bool = False,
    reporter: tuple[dict[str, str], uuid.UUID] | None = None,
) -> dict:
    """A public dispute about the shop: a new buyer files it, a moderator approves it (verified,
    public, with a case number); with `reply`, the store answers in the thread."""
    headers, user_id = reporter or await buyer(session, signup, age_days=40)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.post(
        f"{API}/claims",
        json=claim_body(ids, title=title, target={"type": "profile", "value": shop.profile.url}),
        headers=headers,
    )
    assert r.status_code == 201, r.text
    claim_id = r.json()["id"]
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/approve", json={"target_confirmed": True}, headers=mod
    )
    assert r.status_code == 200, r.text
    if reply:
        proofs = await evidence_ids(api, shop.headers, "item_photo")
        r = await api.post(
            f"{API}/claims/{claim_id}/entries",
            json={
                "entry_type": "response",
                "text": "La commande est partie telle quelle, voici la photo du colis.",
                "evidence_ids": proofs,
            },
            headers=shop.headers,
        )
        assert r.status_code == 201, r.text
    return {"claim_id": claim_id, "headers": headers, "user_id": user_id}
