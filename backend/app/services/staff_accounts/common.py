import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError
from app.models.users import User
from app.services.auth import AuthError
from app.services.email import decrypt_email, email_hmac
from app.services.permissions import STAFF_ROLES

AUDIT_SIGN_IN = "auth.staff_sign_in"


class StaffCodeRequiredError(AuthError):
    code = "staff_code_required"


class StaffTokenInvalidError(AuthError):
    code = "staff_token_invalid"


class CodeInvalidError(AuthError):
    code = "code_invalid"

    def __init__(self, attempts_left: int):
        super().__init__("wrong code")
        self.extra = {"attempts_left": attempts_left}


class CodeInvalidForSessionError(AppError):
    status_code = 422
    code = "code_invalid"

    def __init__(self, attempts_left: int):
        super().__init__("wrong code")
        self.extra = {"attempts_left": attempts_left}


class CodeExpiredError(AppError):
    status_code = 422
    code = "code_expired"


class StaffAccountsSeparateError(AppError):
    status_code = 422
    code = "staff_accounts_separate"


async def staff_by_email(
    session: AsyncSession, crypto: IdentifierCrypto, email: str
) -> User | None:
    user = await session.scalar(select(User).where(User.email_hmac == email_hmac(crypto, email)))
    if user is None or user.role_code not in STAFF_ROLES:
        return None
    return user


async def staff_by_id(session: AsyncSession, user_id: uuid.UUID) -> User | None:
    user = await session.get(User, user_id)
    if user is None or user.role_code not in STAFF_ROLES:
        return None
    return user


def staff_email(crypto: IdentifierCrypto, user: User) -> str:
    return decrypt_email(crypto, user.email_encrypted) if user.email_encrypted else ""


def enable_key(user_id: uuid.UUID) -> str:
    return f"enable:{user_id}"
