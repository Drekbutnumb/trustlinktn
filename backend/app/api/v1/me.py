import uuid
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.models.identity import Identifier

router = APIRouter(prefix="/api/v1/me", tags=["me"])


class MeOut(BaseModel):
    id: uuid.UUID
    phone: str  # masked
    role: str
    display_name: str | None
    language: str


class MeUpdateIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=64)
    language: Literal["ar", "fr", "en"] | None = None


async def _out(user, session) -> MeOut:
    phone = await session.get_one(Identifier, user.phone_identifier_id)
    return MeOut(
        id=user.id,
        phone=phone.display_hint,
        role=user.role_code,
        display_name=user.display_name,
        language=user.language,
    )


@router.get("", response_model=MeOut)
async def get_me(user: CurrentUser, session: DbSession) -> MeOut:
    return await _out(user, session)


@router.patch("", response_model=MeOut)
async def update_me(body: MeUpdateIn, user: CurrentUser, session: DbSession) -> MeOut:
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    await session.commit()
    return await _out(user, session)
