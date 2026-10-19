from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models.users import User
from app.services.audit import audit


class AccountDeletedError(AppError):
    status_code = 401
    code = "account_deleted"


def is_deleted(user: User) -> bool:
    return user.status == "deleted" or user.deleted_at is not None


async def cancel_if_pending(session: AsyncSession, user: User, now: datetime | None = None) -> bool:
    if is_deleted(user):
        raise AccountDeletedError("this account was deleted")
    if user.deletion_requested_at is None:
        return False
    now = now or datetime.now(UTC)
    if user.deletion_due_at is not None and user.deletion_due_at <= now:
        raise AccountDeletedError("this account was deleted")
    asked = user.deletion_requested_at
    user.deletion_requested_at = None
    user.deletion_due_at = None
    audit(
        session,
        user.id,
        "account.deletion_cancelled",
        "user",
        user.id,
        {"asked_at": asked.isoformat()},
    )
    await session.flush()
    return True
