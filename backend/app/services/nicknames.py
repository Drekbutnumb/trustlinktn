"""Nicknames: the public name of an account (shown in communities, replies...).

Stored lowercase, 3-20 characters from [a-z0-9._], unique. Refused:
- `nickname_invalid`: wrong length or characters;
- `nickname_reserved`: a reserved name (settings `nickname_reserved`), exactly or as a
  prefix, dots and underscores ignored ("ad.min", "admin_tn");
- `nickname_not_allowed`: a phone number (the display-name rule) or a label word
  (settings `label_words`), as a word ("scammer_tn") or glued inside ("tunisiascammer"
  for label words of 5+ letters; shorter ones only as words, "familiar" stays fine);
- `nickname_taken` (409): someone has it.
"""

import re
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ValidationFailedError
from app.models.users import User
from app.services.community.filters import normalize as text_skeleton
from app.services.community.present import check_display_name
from app.services.settings import get_setting

NICKNAME_RE = re.compile(r"^[a-z0-9._]{3,20}$")
_GLUED_LABEL_MIN = 5  # label words this long are refused even glued to other letters


class NicknameTakenError(AppError):
    status_code = 409
    code = "nickname_taken"


def normalize_nickname(raw: str) -> str:
    return raw.strip().lower()


def _squash(value: str) -> str:
    return value.replace(".", "").replace("_", "")


def nickname_problem(
    nickname: str, reserved: Sequence[str], label_words: Sequence[str]
) -> tuple[str, str] | None:
    """(code, message) for the first rule the (normalized) nickname breaks, or None."""
    if not NICKNAME_RE.fullmatch(nickname):
        return (
            "nickname_invalid",
            "3 to 20 characters: letters a-z, digits, dot or underscore",
        )
    squashed = _squash(nickname)
    for word in reserved:
        word = _squash(str(word).lower())
        if word and squashed.startswith(word):
            return "nickname_reserved", "this nickname is reserved, pick another one"
    spaced = nickname.replace(".", " ").replace("_", " ")
    if check_display_name(spaced, list(label_words)).blocked:
        return "nickname_not_allowed", "a nickname can't hold a phone number or a label word"
    skeleton = text_skeleton(squashed)
    for word in label_words:
        label = text_skeleton(str(word)).replace(" ", "")
        if len(label) >= _GLUED_LABEL_MIN and label.isascii() and label in skeleton:
            return "nickname_not_allowed", "a nickname can't hold a label word"
    return None


async def _rules(session: AsyncSession) -> tuple[list[str], list[str]]:
    reserved = [str(w) for w in await get_setting(session, "nickname_reserved")]
    words = [str(w) for w in await get_setting(session, "label_words")]
    return reserved, words


async def is_taken(session: AsyncSession, nickname: str) -> bool:
    return (await session.scalar(select(User.id).where(User.nickname == nickname))) is not None


async def check_nickname(session: AsyncSession, raw: str) -> str:
    """Normalized nickname, or raise the rule's error (422, or 409 nickname_taken)."""
    nickname = normalize_nickname(raw)
    problem = nickname_problem(nickname, *await _rules(session))
    if problem:
        raise ValidationFailedError(problem[1], code=problem[0])
    if await is_taken(session, nickname):
        raise NicknameTakenError("this nickname is taken")
    return nickname


async def availability(session: AsyncSession, raw: str) -> str | None:
    """None if the nickname can be taken now, else the reason code."""
    nickname = normalize_nickname(raw)
    problem = nickname_problem(nickname, *await _rules(session))
    if problem:
        return problem[0]
    return "nickname_taken" if await is_taken(session, nickname) else None
