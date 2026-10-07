"""Staff: look at a user (as a reporter / reported party) and restrict them.

Moderators: filing / lookup suspensions on regular users.
Admin: all kinds, including account suspension and sanctions on staff.
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.deps import DbSession, RedisDep, require_role
from app.api.v1.admin import SanctionOut, UserOut
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.account_data.phone_release import free_phone
from app.services.admin import AdminService
from app.services.sanctions import SanctionService

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: users"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


class SanctionIn(BaseModel):
    kind: Literal["filing_suspended", "lookups_suspended", "account_suspended"] = Field(
        description="account_suspended: admins only"
    )
    reason: str = Field(min_length=5, max_length=1000, description="shown to the user")
    days: int | None = Field(default=None, ge=1, le=3650, description="empty = until lifted")


class LiftIn(BaseModel):
    reason: str = Field(min_length=5, max_length=1000)


class FreePhoneIn(BaseModel):
    reason: str = Field(
        min_length=5, max_length=1000, description="why the number is freed (kept in the audit log)"
    )


class FreePhoneOut(BaseModel):
    user_id: uuid.UUID = Field(description="the deleted account, which no longer holds the number")
    phone_free: bool = Field(description="true: the number can sign up again, as a new account")


@router.get("/users/{user_id}", response_model=UserOut, summary="A user, for staff")
async def get_moderation_user(
    user_id: uuid.UUID, _: Staff, session: DbSession, redis: RedisDep
) -> UserOut:
    """Moderator or admin. The user as reporter and reported party: claims filed and
    against, sanctions, stores, credibility (masked phone).

    Errors: `403 forbidden`, `404 not_found`."""
    return UserOut.of(await AdminService(session, redis, get_crypto()).profile(user_id))


@router.post("/users/{user_id}/sanctions", response_model=SanctionOut, summary="Sanction a user")
async def impose_sanction(
    user_id: uuid.UUID, body: SanctionIn, actor: Staff, session: DbSession, redis: RedisDep
) -> SanctionOut:
    """Moderator (filing / lookup suspensions on regular users) or admin (all kinds,
    staff included). Returns the sanction; the user can appeal it.

    Errors: `403 forbidden`, `403 admin_only`, `403 self_sanction`, `404 not_found`."""
    sanction = await SanctionService(session, redis).impose(
        actor, user_id, body.kind, body.reason, body.days
    )
    await session.commit()
    return SanctionOut.of(sanction)


@router.post("/sanctions/{sanction_id}/lift", response_model=SanctionOut, summary="Lift a sanction")
async def lift_sanction(
    sanction_id: uuid.UUID, body: LiftIn, actor: Staff, session: DbSession, redis: RedisDep
) -> SanctionOut:
    """Moderator or admin (same rules as imposing it). Returns the lifted sanction.

    Errors: `403 forbidden`, `403 admin_only`, `403 self_sanction`, `404 not_found`,
    `400 already_lifted`."""
    sanction = await SanctionService(session, redis).lift(actor, sanction_id, body.reason)
    await session.commit()
    return SanctionOut.of(sanction)


@router.post(
    "/users/{user_id}/free-phone",
    response_model=FreePhoneOut,
    summary="Free a deleted account's number",
)
async def free_deleted_phone(
    user_id: uuid.UUID, body: FreePhoneIn, actor: Staff, session: DbSession
) -> FreePhoneOut:
    """Moderator or admin, with a written reason (audit log). The account was deleted and its
    number answers `409 phone_account_deleted` at sign-up: after this the number can sign up
    again, as a new account (the old one stays deleted; what was reported about the number stays
    with the number).

    Errors: `403 forbidden`, `404 not_found`, `409 account_not_deleted`, `409 phone_already_free`,
    `422 reason_required`."""
    await free_phone(session, get_crypto(), actor, user_id, body.reason)
    await session.commit()
    return FreePhoneOut(user_id=user_id, phone_free=True)
