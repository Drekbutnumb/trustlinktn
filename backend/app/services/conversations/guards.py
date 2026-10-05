"""What a message may carry (MSG-3), in one place.

- **Label words** ("scammer", "na9ab", "نصاب"... setting `label_words`) are refused: `422
  accusation_not_allowed`, the community's `ContentBlockedError` envelope (`field` "body", the
  `spans`, `suggest: "file_claim"`). A conversation describes facts; a wrong goes to a dispute.
- **Phone numbers** are masked before the message is saved (`masked = true`): a conversation never
  carries a phone number; the buyer's number and address stay on the order (ORD-6, logged).
- **A store asking to be paid first** ("payez d'avance", "pay first"... setting
  `pay_first_phrases`) is saved with `pay_first = true`, on the store's side only: the buyer reads
  the message with a warning ("on paie au livreur"). Never blocked, never hidden.
- **One photo**: a ready image the author uploaded (`POST /media/uploads`, then complete), attached
  nowhere else (not a post, a comment, a product, the parcel photo of an order, another message). A
  photo where the automatic check saw a phone number (or a face, by the setting) is refused until it
  is masked, like a post's.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.models.commerce import Order
from app.models.community import Media
from app.models.messaging import ConversationMessage
from app.models.users import User
from app.services.catalogue.pay_first import detect_pay_first
from app.services.community.filters import (
    ACCUSATION_BLOCKED,
    ContentBlockedError,
    TextCheck,
    find_label_words,
    find_phone_numbers,
)
from app.services.community.media import CHECK_KEY, MediaFlaggedError, check_state
from app.services.settings import get_setting

PHONE_MASK = "•• ••• •••"
_LABEL_MESSAGE = (
    'Describe the facts instead of labels like "{word}". If you were wronged, open a dispute: the '
    "other side gets a fair chance to answer."
)


def mask_numbers(text: str) -> tuple[str, bool]:
    """The text with every phone number replaced by a mask, and whether there was one."""
    spans = find_phone_numbers(text)
    for start, end in reversed(spans):
        text = text[:start] + PHONE_MASK + text[end:]
    return text, bool(spans)


async def refuse_labels(session: AsyncSession, text: str, field: str = "body") -> None:
    """`422 accusation_not_allowed` when the text holds a label word (setting `label_words`)."""
    words = [str(w) for w in await get_setting(session, "label_words")]
    found = find_label_words(text, words)
    if found:
        raise ContentBlockedError(
            TextCheck(
                blocked_code=ACCUSATION_BLOCKED,
                message=_LABEL_MESSAGE.format(word=found[0][0]),
                label_words=list(dict.fromkeys(w for w, _, _ in found)),
                spans=[(s, e) for _, s, e in found],
                suggest="file_claim",
            ),
            field,
        )


async def guard_message(session: AsyncSession, text: str, side: str) -> tuple[str, bool, bool]:
    """The text as it is saved, whether a number was masked, whether it asks to be paid first.

    Raises `ContentBlockedError` (422 `accusation_not_allowed`) on a label word. `side` is `buyer`
    or `store`: only the store's message is flagged for asking to be paid first."""
    await refuse_labels(session, text)
    saved, masked = mask_numbers(text)
    pay_first = False
    if side == "store":
        phrases = [str(p) for p in await get_setting(session, "pay_first_phrases")]
        pay_first = detect_pay_first(saved, phrases)
    return saved, masked, pay_first


async def check_body(session: AsyncSession, body: str | None) -> str | None:
    """The message text trimmed (None when there is none): `422 invalid_body` when it is longer
    than `message_max_chars`."""
    text = (body or "").strip()
    if not text:
        return None
    limit = int(await get_setting(session, "message_max_chars"))
    if len(text) > limit:
        raise ValidationFailedError(f"a message holds 1 to {limit} characters", "invalid_body")
    return text


async def check_photo(session: AsyncSession, user: User, media_id: uuid.UUID) -> Media:
    """The author's own ready image, attached nowhere else. `422 media_invalid` (upload first, it
    is not yours, it is used elsewhere or is not an image), `422 media_flagged` (a number or a face
    is visible: mask it or send another one)."""
    media = await session.get(Media, media_id, with_for_update=True)
    used = False
    if media is not None:
        used = (
            await session.scalar(
                select(ConversationMessage.id).where(ConversationMessage.media_id == media_id)
            )
            is not None
            or await session.scalar(select(Order.id).where(Order.as_pictured_media_id == media_id))
            is not None
        )
    if (
        media is None
        or media.uploader_user_id != user.id
        or media.status != "ready"
        or not media.mime.startswith("image/")
        or media.post_id is not None
        or media.comment_id is not None
        or media.product_id is not None
        or media.product_comment_id is not None
        or used
    ):
        raise ValidationFailedError(
            "upload the photo first (POST /media/uploads, then complete)", "media_invalid"
        )
    blocks = [str(k) for k in await get_setting(session, "community_media_check_blocks")]
    if check_state((media.facts or {}).get(CHECK_KEY), blocks) == "flag":
        raise MediaFlaggedError([media.id])
    return media
