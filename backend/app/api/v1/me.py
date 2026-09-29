import uuid
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import CurrentUser, CurrentUserAllowSuspended, DbSession
from app.models.identity import Identifier
from app.models.images import Notification
from app.services.parties import represented_carriers
from app.services.permissions import has_verified_store

router = APIRouter(prefix="/api/v1/me", tags=["me"])


class MeOut(BaseModel):
    id: uuid.UUID
    phone: str  # masked
    role: str
    status: str  # active | suspended (a suspended account can still reply and appeal)
    display_name: str | None
    language: str
    # What the app shows this person (menus, bell).
    verified_store: bool  # store tools: order book, buyer checks, report a buyer
    represented_carriers: list[str]  # delivery companies they answer claims for
    unread_notifications: int


class MeUpdateIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=64)
    language: Literal["ar", "fr", "en"] | None = None


async def _out(user, session) -> MeOut:
    phone = await session.get_one(Identifier, user.phone_identifier_id)
    return MeOut(
        id=user.id,
        phone=phone.display_hint,
        role=user.role_code,
        status=user.status,
        display_name=user.display_name,
        language=user.language,
        verified_store=await has_verified_store(session, user),
        represented_carriers=await represented_carriers(session, user.id),
        unread_notifications=await session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        )
        or 0,
    )


@router.get("", response_model=MeOut)
async def get_me(user: CurrentUserAllowSuspended, session: DbSession) -> MeOut:
    return await _out(user, session)


@router.patch("", response_model=MeOut)
async def update_me(body: MeUpdateIn, user: CurrentUser, session: DbSession) -> MeOut:
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    await session.commit()
    return await _out(user, session)
