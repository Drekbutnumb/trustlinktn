"""J3, answering a thread through the service of its source, with that service's own guards and
errors (the inbox adds none of its own to the first two):

- an **order conversation** or a **private question**: a message in the conversation
  (`ConversationService.send`: label words refused, numbers masked, "pay first" flagged, closed
  conversation `409 conversation_closed`, `429 rate_limited`);
- a **public question or comment**: the store's reply under it (`ProductCommentService.create`:
  no phone number or label word, a product the Marché shows, the rate limits of comments);
- a **review**: the store's one answer (`RatingService.reply`: `409 already_replied`). The text goes
  through the same rules as a reply to a comment, since it is public.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.errors import ValidationFailedError
from app.models.catalogue import ProductComment
from app.models.users import User
from app.services.catalogue.comments import ProductCommentService
from app.services.community import filters
from app.services.conversations.service import ConversationService
from app.services.ratings import RatingService
from app.services.settings import get_setting
from app.services.store_inbox.listing import Row


class Answerer:
    def __init__(
        self,
        session: AsyncSession,
        conversations: ConversationService,
        comments: ProductCommentService,
    ):
        self.s = session
        self.conversations = conversations
        self.comments = comments

    async def answer(self, user: User, row: Row, text: str) -> None:
        """Writes the answer (the caller commits)."""
        if row.source == "conversation":
            await self.conversations.send(user, row.ref_id, body=text)
        elif row.source == "comment":
            comment = await self.s.get_one(ProductComment, row.ref_id)
            await self.comments.create(
                user, comment.product_id, text, kind="comment", parent_id=comment.id
            )
        else:
            await self._review(user, row.ref_id, text)

    async def _review(self, user: User, rating_id: uuid.UUID, text: str) -> None:
        text = (text or "").strip()
        low = int(await get_setting(self.s, "store_inbox_review_reply_min"))
        high = int(await get_setting(self.s, "store_inbox_review_reply_max"))
        if not low <= len(text) <= high:
            raise ValidationFailedError(
                f"an answer to a review holds {low} to {high} characters", code="invalid_body"
            )
        await filters.ensure_allowed(self.s, body=text)  # public: no number, no label word
        await RatingService(self.s, get_crypto()).reply(user, rating_id, text)
