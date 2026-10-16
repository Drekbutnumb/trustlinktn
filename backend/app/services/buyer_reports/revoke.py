"""Staff revoke an account's buyer reports, and give them back.

Through the sanctions service (kind `buyer_checks_revoked`, a moderator's kind): the reason is
written and shown to the store (it reads it in Paramètres and can appeal it), the store is told
(notification `sanction.imposed`), the audit log keeps who and why. While it holds,
`permissions.can_check_buyers` answers no: a check of a number shows the store side only, never a
buyer report (its other lookups, its orders and their contact views stay). `days` empty = until
lifted. An open flag of the nightly scan for the account is closed as `revoked` with the sanction.
`restore` lifts it (written reason, audit log); the generic lift does the same.
"""

import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.models.system import BuyerCheckFlag
from app.models.users import User, UserSanction
from app.services.audit import audit
from app.services.buyer_reports.trace import active_revocation
from app.services.identity.staff import clean_reason
from app.services.permissions import BUYER_CHECKS_REVOKED
from app.services.sanctions import SanctionService


class RevocationStateError(AppError):
    status_code = 409
    code = "conflict"


async def revoke(
    session: AsyncSession,
    redis: Redis,
    actor: User,
    user_id: uuid.UUID,
    reason: str,
    days: int | None = None,
    flag_id: uuid.UUID | None = None,
) -> tuple[UserSanction, BuyerCheckFlag | None]:
    why = clean_reason(reason)
    if await active_revocation(session, user_id) is not None:
        raise RevocationStateError(
            "this account's buyer reports are already revoked", code="already_revoked"
        )
    if flag_id is not None:
        flag = await session.get(BuyerCheckFlag, flag_id, with_for_update=True)
        if flag is None or flag.user_id != user_id:
            raise NotFoundError("flag not found")
        if flag.status != "open":
            raise RevocationStateError("this flag was already decided", code="flag_decided")
    else:
        flag = await session.scalar(
            select(BuyerCheckFlag)
            .where(BuyerCheckFlag.user_id == user_id, BuyerCheckFlag.status == "open")
            .with_for_update()
        )
    sanction = await SanctionService(session, redis).impose(
        actor, user_id, BUYER_CHECKS_REVOKED, why, days
    )
    if flag is not None:
        flag.status = "revoked"
        flag.decided_at = datetime.now(UTC)
        flag.decided_by = actor.id
        flag.decision_reason = why
        flag.sanction_id = sanction.id
        audit(
            session,
            actor.id,
            "buyer_check_flag.revoked",
            "buyer_check_flag",
            flag.id,
            {"reason": why, "sanction_id": str(sanction.id), "user_id": str(user_id)},
        )
    await session.flush()
    return sanction, flag


async def restore(
    session: AsyncSession, redis: Redis, actor: User, user_id: uuid.UUID, reason: str
) -> UserSanction:
    why = clean_reason(reason)
    sanction = await active_revocation(session, user_id)
    if sanction is None:
        raise RevocationStateError(
            "this account's buyer reports are not revoked", code="not_revoked"
        )
    return await SanctionService(session, redis).lift(actor, sanction.id, why)
