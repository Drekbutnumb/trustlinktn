import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.api.deps import DbSession, RedisDep, require_role
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.staff_accounts.accounts import StaffAccountService, StaffRow

router = APIRouter(prefix="/api/v1/admin/staff-accounts", tags=["staff accounts"])
Admin = Annotated[User, Depends(require_role("admin"))]


def get_staff_account_service(session: DbSession, redis: RedisDep) -> StaffAccountService:
    return StaffAccountService(session, redis, get_crypto())


Service = Annotated[StaffAccountService, Depends(get_staff_account_service)]


class StaffAccountOut(BaseModel):
    id: uuid.UUID
    email: str
    nickname: str
    display_name: str
    role: str = Field(description="moderator | admin")
    status: str = Field(description="active | suspended")
    email_code_on: bool
    created_at: datetime
    last_active_at: datetime | None

    @classmethod
    def of(cls, row: StaffRow) -> "StaffAccountOut":
        u = row.user
        return cls(
            id=u.id,
            email=row.email,
            nickname=u.nickname or "",
            display_name=u.display_name or u.nickname or "",
            role=u.role_code,
            status=u.status,
            email_code_on=u.email_code_on_at is not None,
            created_at=u.created_at,
            last_active_at=u.last_active_at,
        )


class StaffAccountIn(BaseModel):
    email: str = Field(min_length=3, max_length=254, examples=["sana.team@exemple.tn"])
    nickname: str = Field(
        min_length=1, max_length=40, description="3-20 characters: a-z 0-9 . _ (unique)"
    )
    display_name: str = Field(min_length=1, max_length=80, description="2-64 characters")
    role: Literal["moderator", "admin"]
    password: str = Field(min_length=1, max_length=128)


class StaffAccountPatchIn(BaseModel):
    """Send only the fields to change."""

    role: Literal["moderator", "admin"] | None = None
    status: Literal["active", "suspended"] | None = None
    email_code_on: Literal[False] | None = Field(
        default=None, description="false: turn a member's e-mail code off (lost access)"
    )


class StaffPasswordIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class StaffPasswordOut(BaseModel):
    sessions_revoked: int


@router.get("", response_model=list[StaffAccountOut], summary="List the staff accounts")
async def list_staff_accounts(_: Admin, svc: Service) -> list[StaffAccountOut]:
    """Admin. Every moderator and admin account, admins first, then by creation date.
    Errors: `403 forbidden`."""
    return [StaffAccountOut.of(row) for row in await svc.accounts()]


@router.post(
    "",
    response_model=StaffAccountOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a staff account",
)
async def create_staff_account(body: StaffAccountIn, admin: Admin, svc: Service) -> StaffAccountOut:
    """Admin. Creates a moderator or admin account with an e-mail and a password (no phone, no
    sign-up; logged as `staff.create`). The e-mail code starts off; the member turns it on in
    their own "Mon accès".
    Errors: `403 forbidden`, `409 email_taken`, `409 nickname_taken`, `422 email_invalid`, `422
    nickname_invalid` / `nickname_not_allowed`, `422 display_name_invalid`, `422
    password_too_short` / `password_too_long` / `password_too_common` /
    `password_contains_personal`."""
    row = await svc.create(
        admin,
        email=body.email,
        nickname=body.nickname,
        display_name=body.display_name,
        role=body.role,
        password=body.password,
    )
    await svc.s.commit()
    return StaffAccountOut.of(row)


@router.patch("/{user_id}", response_model=StaffAccountOut, summary="Change a staff account")
async def update_staff_account(
    user_id: uuid.UUID, body: StaffAccountPatchIn, admin: Admin, svc: Service
) -> StaffAccountOut:
    """Admin. Changes the rank (moderator or admin) and/or the status (active or suspended: the
    account's sessions are signed out), and/or turns the member's e-mail code off (lost access;
    turning it on is the member's own step). Logged as `staff.update` / `staff.email_code_off`.
    Errors: `403 forbidden`, `404 not_found`, `400 last_admin` (never fewer than one active
    admin), `400 not_yourself` (an admin cannot suspend, demote or change the code of
    themself)."""
    row = await svc.update(
        admin,
        user_id,
        role=body.role,
        status=body.status,
        email_code_off=body.email_code_on is False,
    )
    await svc.s.commit()
    return StaffAccountOut.of(row)


@router.post(
    "/{user_id}/password",
    response_model=StaffPasswordOut,
    summary="Set a staff member's password",
)
async def set_staff_password(
    user_id: uuid.UUID, body: StaffPasswordIn, admin: Admin, svc: Service
) -> StaffPasswordOut:
    """Admin. Sets the member's password (the sign-up rules) and signs all their sessions out
    (logged as `staff.password_reset`). Your own password changes in "Mon accès".
    Errors: `403 forbidden`, `404 not_found`, `400 not_yourself`, `422 password_too_short` /
    `password_too_long` / `password_too_common` / `password_contains_personal`."""
    revoked = await svc.set_password(admin, user_id, body.password)
    await svc.s.commit()
    return StaffPasswordOut(sessions_revoked=revoked)
