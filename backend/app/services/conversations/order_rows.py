"""The last message and the unread count of an order's conversation, for the rows of the order lists
(section 9c, ORD-7: "Mes commandes" and the store's orders).

One conversation per order (`uq_conversations_order`). Built for a whole page at once (two queries),
never one query per order. The text is the message as saved (label words refused, phone numbers
masked at writing), cut to one short line; a message a moderator removed counts for nothing. The
unread count is the other side's messages written after my last read (every one of them when I never
read), the same rule as the Messages page (`queries.unread`).
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_order_schemas import OrderLastMessageOut
from app.models.messaging import Conversation, ConversationMessage
from app.services.conversations.common import BUYER, other_side
from app.services.conversations.present import preview

ORDER_PREVIEW = 80  # characters of the last message on an order row


async def order_message_facts(
    session: AsyncSession, order_ids: Sequence[uuid.UUID], my_side: str
) -> dict[uuid.UUID, tuple[OrderLastMessageOut | None, int]]:
    """For each order that has a conversation: (its last message, how many are unread for me).
    `my_side` is `buyer` or `store`; an order with no conversation is left out."""
    if not order_ids:
        return {}
    convs = {
        c.id: c
        for c in await session.scalars(
            select(Conversation).where(Conversation.order_id.in_(list(order_ids)))
        )
    }
    if not convs:
        return {}
    last = {
        m.conversation_id: m
        for m in await session.scalars(
            select(ConversationMessage)
            .ext(distinct_on(ConversationMessage.conversation_id))
            .where(
                ConversationMessage.conversation_id.in_(list(convs)),
                ConversationMessage.removed_at.is_(None),
            )
            .order_by(
                ConversationMessage.conversation_id,
                ConversationMessage.created_at.desc(),
                ConversationMessage.id.desc(),
            )
        )
    }
    read_at = Conversation.buyer_read_at if my_side == BUYER else Conversation.store_read_at
    unread = dict(
        (
            await session.execute(
                select(ConversationMessage.conversation_id, func.count())
                .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
                .where(
                    ConversationMessage.conversation_id.in_(list(convs)),
                    ConversationMessage.side == other_side(my_side),
                    ConversationMessage.removed_at.is_(None),
                    or_(read_at.is_(None), ConversationMessage.created_at > read_at),
                )
                .group_by(ConversationMessage.conversation_id)
            )
        ).all()
    )
    out: dict[uuid.UUID, tuple[OrderLastMessageOut | None, int]] = {}
    for conv_id, conv in convs.items():
        message = last.get(conv_id)
        out[conv.order_id] = (  # type: ignore[index]
            OrderLastMessageOut(
                preview=preview(message.body, ORDER_PREVIEW) or "",
                at=message.created_at,
                mine=message.side == my_side,
                photo=message.media_id is not None,
            )
            if message is not None
            else None,
            int(unread.get(conv_id, 0)),
        )
    return out
