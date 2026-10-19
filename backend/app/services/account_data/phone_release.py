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
    marker = f"freed:{user.id}"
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
