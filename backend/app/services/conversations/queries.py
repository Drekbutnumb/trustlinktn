"""The SQL of "unread" and "to answer": one definition for the list, its tabs and counts, the menu
badge (`GET /me/counters`) and the notification rule.

- **Unread** (for me): the other side's messages written after my last read (every one of them when
  I never read). A message a moderator removed counts for nothing.
- **To answer** (a store's): the last message of the conversation is the buyer's.
"""

import uuid
from datetime import datetime

from sqlalchemy import ColumnElement, Text, and_, cast, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product
from app.models.commerce import Order, OrderLine
from app.models.identity import Profile
from app.models.messaging import Conversation, ConversationMessage
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.conversations.common import BUYER, ORDER, QUESTION, STORE

FILTERS = ("all", "orders", "questions", "unread", "todo")


def mine(user_id: uuid.UUID) -> ColumnElement[bool]:
    """The conversations the account is a side of (as the buyer, or as the store's account)."""
    return or_(Conversation.buyer_user_id == user_id, Conversation.store_user_id == user_id)


def _unread_from(side: str, read_at) -> ColumnElement[bool]:
    return exists().where(
        ConversationMessage.conversation_id == Conversation.id,
        ConversationMessage.side == side,
        ConversationMessage.removed_at.is_(None),
        or_(read_at.is_(None), ConversationMessage.created_at > read_at),
    )


def unread(user_id: uuid.UUID) -> ColumnElement[bool]:
    """Something is unread for this account, on either side."""
    return or_(
        and_(
            Conversation.buyer_user_id == user_id, _unread_from(STORE, Conversation.buyer_read_at)
        ),
        and_(
            Conversation.store_user_id == user_id, _unread_from(BUYER, Conversation.store_read_at)
        ),
    )


def to_answer(user_id: uuid.UUID) -> ColumnElement[bool]:
    """The account is the store of the conversation and the buyer wrote last."""
    last_side = (
        select(ConversationMessage.side)
        .where(
            ConversationMessage.conversation_id == Conversation.id,
            ConversationMessage.removed_at.is_(None),
        )
        .order_by(ConversationMessage.created_at.desc(), ConversationMessage.id.desc())
        .limit(1)
        .scalar_subquery()
    )
    return and_(Conversation.store_user_id == user_id, last_side == BUYER)


def of_kind(kind: str) -> ColumnElement[bool]:
    return Conversation.kind_code == kind


def tab(name: str, user_id: uuid.UUID) -> ColumnElement[bool] | None:
    """The condition of one tab of the list (None: all)."""
    return {
        "orders": of_kind(ORDER),
        "questions": of_kind(QUESTION),
        "unread": unread(user_id),
        "todo": to_answer(user_id),
    }.get(name)


def _like(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def matching(user_id: uuid.UUID, q: str) -> ColumnElement[bool]:
    """The search: the product's name, the order reference or what it holds, the other side's name
    (a store's name when I am the buyer, a buyer's nickname when I am the store, order
    conversations only: a question stays anonymous)."""
    like = _like(q.strip())
    return or_(
        Conversation.product_id.in_(
            select(Product.id).where(Product.name.ilike(like, escape="\\"))
        ),
        Conversation.order_id.in_(
            select(Order.id).where(
                or_(
                    Order.reference.ilike(like, escape="\\"),
                    cast(Order.items, Text).ilike(like, escape="\\"),
                )
            )
        ),
        Conversation.order_id.in_(
            select(OrderLine.order_id).where(OrderLine.name.ilike(like, escape="\\"))
        ),
        and_(
            Conversation.buyer_user_id == user_id,
            or_(
                Conversation.store_profile_id.in_(
                    select(StoreDetails.profile_id).where(
                        StoreDetails.name.ilike(like, escape="\\")
                    )
                ),
                Conversation.store_profile_id.in_(
                    select(Profile.id).where(Profile.current_handle.ilike(like, escape="\\"))
                ),
            ),
        ),
        and_(
            Conversation.store_user_id == user_id,
            of_kind(ORDER),
            Conversation.buyer_user_id.in_(
                select(User.id).where(User.nickname.ilike(like, escape="\\"))
            ),
        ),
    )


def activity():
    """Newest activity first: the last message, else the day the conversation was opened."""
    return func.coalesce(Conversation.last_message_at, Conversation.created_at)


async def messages_unread(session: AsyncSession, user_id: uuid.UUID) -> int:
    """The menu badge: conversations with something unread for me, both sides."""
    return int(
        await session.scalar(
            select(func.count()).select_from(Conversation).where(mine(user_id), unread(user_id))
        )
        or 0
    )


async def other_has_unread(
    session: AsyncSession, conv_id: uuid.UUID, my_side: str, other_read_at: datetime | None
) -> bool:
    """Before I write: does the other side already have something of mine it has not read?"""
    conditions = [
        ConversationMessage.conversation_id == conv_id,
        ConversationMessage.side == my_side,
        ConversationMessage.removed_at.is_(None),
    ]
    if other_read_at is not None:
        conditions.append(ConversationMessage.created_at > other_read_at)
    return (
        await session.scalar(select(ConversationMessage.id).where(*conditions).limit(1)) is not None
    )
