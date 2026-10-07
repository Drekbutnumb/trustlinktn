"""A moderator frees a deleted account's number (F3, OQ 52).

The identity core keeps the number of a deleted account, so signing up with it answers `409
phone_account_deleted` (services/signup.py). A moderator who gives a written reason can free it:
the deleted account stops holding the number (it is moved to a placeholder that no lookup finds,
the way a phone change moves a live account to another number), and the number can sign up again
like any new one, with a new account. The old account stays deleted, with everything that stays
after a deletion; what was reported about the number stays with the number (the identifier is
untouched). One audit line names who freed it, why, and the two identifiers.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.identity import Identifier
from app.models.users import User
from app.services.audit import audit
from app.services.claims import ConflictError

FREED_SOURCE = "phone_freed"


class AccountNotDeletedError(ConflictError):
    code = "account_not_deleted"


class PhoneAlreadyFreeError(ConflictError):
    code = "phone_already_free"


async def free_phone(
    session: AsyncSession,
    crypto: IdentifierCrypto,
    staff: User,
    user_id: uuid.UUID,
    reason: str,
) -> Identifier:
    """Frees the number of a deleted account (flush, no commit); returns the placeholder the
    account holds from now on. Errors: `404 not_found`, `409 account_not_deleted`, `409
    phone_already_free`, `422 reason_required`."""
    reason = " ".join(reason.split())
    if len(reason) < 5:
        raise ValidationFailedError("write why the number is freed", code="reason_required")
    user = await session.get(User, user_id, with_for_update=True)
    if user is None:
        raise NotFoundError("user not found")
    if user.status != "deleted":
        raise AccountNotDeletedError("only the number of a deleted account can be freed")
    old = await session.get_one(Identifier, user.phone_identifier_id)
    if old.first_source == FREED_SOURCE:
        raise PhoneAlreadyFreeError("this number is already free")
    marker = f"freed:{user.id}"  # not a number: nothing looks it up, nothing can sign in with it
    placeholder = Identifier(
        type_code=old.type_code,
        value_hmac=crypto.hmac(old.type_code, marker),
        hmac_key_version=crypto.hmac_version,
        value_encrypted=crypto.encrypt(marker, aad=old.type_code),
        display_hint="number freed",
        first_source=FREED_SOURCE,
        deleted_at=datetime.now(UTC),
    )
    session.add(placeholder)
    await session.flush()
    user.phone_identifier_id = placeholder.id
    audit(
        session,
        staff.id,
        "user.free_phone",
        "user",
        user.id,
        {
            "reason": reason,
            "old_identifier_id": str(old.id),
            "placeholder_identifier_id": str(placeholder.id),
        },
    )
    await session.flush()
    return placeholder
