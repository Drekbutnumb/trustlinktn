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
from app.services.impact.refusals import count_refusal
from app.services.settings import get_setting

PHONE_MASK = "•• ••• •••"
_LABEL_MESSAGE = (
    'Describe the facts instead of labels like "{word}". If you were wronged, open a dispute: the '
    "other side gets a fair chance to answer."
)


def mask_numbers(text: str) -> tuple[str, bool]:
    spans = find_phone_numbers(text)
    for start, end in reversed(spans):
        text = text[:start] + PHONE_MASK + text[end:]
    return text, bool(spans)


async def refuse_labels(session: AsyncSession, text: str, field: str = "body") -> None:
    words = [str(w) for w in await get_setting(session, "label_words")]
    found = find_label_words(text, words)
    if found:
        await count_refusal(session, ACCUSATION_BLOCKED, "messages")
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
    await refuse_labels(session, text)
    saved, masked = mask_numbers(text)
    pay_first = False
    if side == "store":
        phrases = [str(p) for p in await get_setting(session, "pay_first_phrases")]
        pay_first = detect_pay_first(saved, phrases)
    return saved, masked, pay_first


async def check_body(session: AsyncSession, body: str | None) -> str | None:
    text = (body or "").strip()
    if not text:
        return None
    limit = int(await get_setting(session, "message_max_chars"))
    if len(text) > limit:
        raise ValidationFailedError(f"a message holds 1 to {limit} characters", "invalid_body")
    return text


async def check_photo(session: AsyncSession, user: User, media_id: uuid.UUID) -> Media:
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
