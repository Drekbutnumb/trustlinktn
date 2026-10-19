import asyncio
from functools import cache
from pathlib import Path

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.errors import ValidationFailedError

MAX_LENGTH = 128
_COMMON_FILE = Path(__file__).parent / "data" / "common_passwords.txt"
_hasher = PasswordHasher()


@cache
def common_passwords() -> frozenset[str]:
    lines = _COMMON_FILE.read_text(encoding="utf-8").splitlines()
    return frozenset(
        line.strip().lower() for line in lines if line.strip() and not line.startswith("#")
    )


def hash_password(password: str) -> str:
    return _hasher.hash(password)


async def hash_password_async(password: str) -> str:
    return await asyncio.to_thread(hash_password, password)


def verify_password(password_hash: str | None, password: str) -> bool:
    if not password_hash:
        return False
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


async def verify_password_async(password_hash: str | None, password: str) -> bool:
    return await asyncio.to_thread(verify_password, password_hash, password)


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def _squash(value: str) -> str:
    return "".join(ch for ch in value.lower() if ch.isalnum())


def check_password(
    password: str,
    min_length: int,
    *,
    nickname: str | None = None,
    phone_e164: str | None = None,
) -> None:
    if len(password) < min_length:
        raise ValidationFailedError(
            f"use at least {min_length} characters", code="password_too_short"
        )
    if len(password) > MAX_LENGTH:
        raise ValidationFailedError(
            f"use at most {MAX_LENGTH} characters", code="password_too_long"
        )
    lowered = password.lower()
    if lowered in common_passwords() or len(set(lowered)) <= 2:
        raise ValidationFailedError(
            "this password is too common, pick another one", code="password_too_common"
        )
    squashed = _squash(password)
    personal = []
    if nickname:
        personal.append(_squash(nickname))
    if phone_e164:
        digits = "".join(ch for ch in phone_e164 if ch.isdigit())
        national = digits[3:] if digits.startswith("216") else digits
        personal.append(national)
    if any(p and len(p) >= 3 and p in squashed for p in personal):
        raise ValidationFailedError(
            "don't use your nickname or phone number in the password",
            code="password_contains_personal",
        )
