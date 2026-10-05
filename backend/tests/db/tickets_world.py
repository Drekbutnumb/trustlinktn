"""A world for the ticket tests (section 7b, part B): staff, proofs uploaded as the app does it,
posts and comments, orders with a carrier, conversations with their messages, ratings. People and
stores are invented; rows are written directly so a ticket test does not depend on the services
that build them.
"""

import itertools
import os
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.commerce import Order, OrderLine, StoreRating
from app.models.community import Comment, Community, Post
from app.models.images import Notification
from app.models.messaging import Conversation, ConversationMessage, Ticket
from app.models.system import Setting
from app.models.users import User
from tests.db.market_world import API, next_phone

__all__ = [
    "ACCOUNT_TICKET",
    "API",
    "BODY",
    "add_comment",
    "add_conversation",
    "add_order",
    "add_post",
    "add_rating",
    "ago",
    "kinds_of",
    "make_staff",
    "set_setting",
    "tickets_of",
    "upload_proof",
]

BODY = "Sous la publication de la boutique, un commentaire donne un numéro pour commander ailleurs."
ACCOUNT_TICKET = {
    "subject": "account",
    "reason": "account_change_number",
    "body": "J'ai perdu mon ancienne carte SIM, je voudrais changer de numéro.",
}
_REFERENCES = itertools.count(1)


def ago(**delta) -> datetime:
    return datetime.now(UTC) - timedelta(**delta)


async def set_setting(session, key: str, value) -> None:
    session.add(Setting(key=key, value=value))
    await session.commit()


async def make_staff(signup, session, role: str = "moderator"):
    """(headers, user id) of a moderator or admin."""
    headers, user_id = await signup(next_phone())
    await session.execute(update(User).where(User.id == uuid.UUID(user_id)).values(role_code=role))
    await session.commit()
    return headers, uuid.UUID(user_id)


async def upload_proof(api, headers, kind: str = "chat_screenshot") -> str:
    """A proof file uploaded with the evidence flow (request, PUT, complete): its id."""
    data = b"\xff\xd8\xff\xe0" + os.urandom(64)
    r = await api.post(
        f"{API}/evidence/uploads",
        json={"kind": kind, "mime": "image/jpeg", "size_bytes": len(data)},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    r = await api.post(f"{API}/evidence/{ticket['evidence']['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["id"]


async def add_post(session, author_id: uuid.UUID, title: str = "Livraison à Sfax ?") -> Post:
    community = await session.scalar(select(Community).limit(1))
    if community is None:
        community = Community(slug=f"talk-{uuid.uuid4().hex[:6]}", name="Livraison")
        session.add(community)
        await session.flush()
    post = Post(
        community_id=community.id,
        author_user_id=author_id,
        kind="discussion",
        title=title,
        body="Quelqu'un a déjà commandé à Sfax ?",
    )
    session.add(post)
    await session.commit()
    return post


async def add_comment(
    session, post: Post, author_id: uuid.UUID, body: str = "Moi oui, tout est arrivé."
) -> Comment:
    comment = Comment(post_id=post.id, author_user_id=author_id, body=body)
    session.add(comment)
    await session.commit()
    return comment


async def add_order(
    session,
    buyer_id: uuid.UUID,
    shop,
    product: Product,
    *,
    carrier_code: str | None = None,
    status: str = "delivered",
    created_at: datetime | None = None,
) -> Order:
    """A Marché order of the buyer at the shop, with one line for the product."""
    identifier_id = await session.scalar(
        select(User.phone_identifier_id).where(User.id == buyer_id)
    )
    order = Order(
        reference=f"ORD-T{next(_REFERENCES):05d}",
        store_profile_id=shop.profile.id,
        seller_user_id=shop.user_id,
        buyer_identifier_id=identifier_id,
        buyer_user_id=buyer_id,
        items=[],
        total=Decimal("96.000"),
        confirm_token=uuid.uuid4().hex[:24],
        source="market",
        status=status,
        carrier_code=carrier_code,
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
    if created_at is not None:
        await session.execute(
            update(Order).where(Order.id == order.id).values(created_at=created_at)
        )
    await session.commit()
    return order


async def add_conversation(
    session,
    buyer_id: uuid.UUID,
    shop,
    order: Order,
    messages: list[tuple[str, str]],
) -> tuple[Conversation, list[ConversationMessage]]:
    """The order's conversation with its messages, oldest first: (side, body)."""
    conversation = Conversation(
        kind_code="order",
        buyer_user_id=buyer_id,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        order_id=order.id,
    )
    session.add(conversation)
    await session.flush()
    rows = []
    for n, (side, body) in enumerate(messages):
        row = ConversationMessage(
            conversation_id=conversation.id,
            author_user_id=buyer_id if side == "buyer" else shop.user_id,
            side=side,
            body=body,
            created_at=ago(minutes=60 - n),
        )
        session.add(row)
        rows.append(row)
    await session.flush()
    conversation.last_message_at = rows[-1].created_at if rows else None
    await session.commit()
    return conversation, rows


async def add_rating(
    session, shop, rater_id: uuid.UUID, comment: str | None = "Colis conforme."
) -> StoreRating:
    rating = StoreRating(
        profile_id=shop.profile.id,
        rater_user_id=rater_id,
        proof_type="receipt_photo",
        matches_photos=5,
        delivery_time=4,
        communication=5,
        packaging=4,
        comment=comment,
        status="published",
    )
    session.add(rating)
    await session.commit()
    return rating


async def kinds_of(session, user_id, kind: str | None = None) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == uuid.UUID(str(user_id)))
    if kind:
        stmt = stmt.where(Notification.kind == kind)
    return list(await session.scalars(stmt.order_by(Notification.created_at, Notification.id)))


async def tickets_of(session, user_id) -> list[Ticket]:
    return list(
        await session.scalars(
            select(Ticket)
            .where(Ticket.author_user_id == uuid.UUID(str(user_id)))
            .order_by(Ticket.created_at, Ticket.id)
        )
    )
