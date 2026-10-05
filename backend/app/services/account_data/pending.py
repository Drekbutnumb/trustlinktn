"""A sign-in during the days of a pending deletion cancels it (ACC-7).

`AuthService` calls `cancel_if_pending` while it signs someone in (password, SMS code, password
reset): before `deletion_due_at` the request is dropped and the sign-in answer says
`deletion_cancelled: true` once; from `deletion_due_at` on (the daily job has not run yet) the
account counts as deleted: `401 account_deleted`.

Light on purpose (models + audit only): the sign-in code imports it.
"""

from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models.users import User
from app.services.audit import audit


class AccountDeletedError(AppError):
    """The account was deleted (or is due for deletion now): it cannot sign in any more."""

    status_code = 401
    code = "account_deleted"


def is_deleted(user: User) -> bool:
    return user.status == "deleted" or user.deleted_at is not None


async def cancel_if_pending(session: AsyncSession, user: User, now: datetime | None = None) -> bool:
    """Signing in again before the due date cancels the deletion. True when one was cancelled.
    `401 account_deleted` for a deleted account and for one whose due date has passed."""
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
