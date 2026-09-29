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
