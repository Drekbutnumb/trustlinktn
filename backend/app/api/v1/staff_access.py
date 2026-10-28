from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, Claims, DbSession, EmailSenderDep, RedisDep, require_role
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.staff_accounts.access import AccessView, StaffAccessService

router = APIRouter(prefix="/api/v1/staff/me", tags=["staff console"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def get_access_service(
    session: DbSession, redis: RedisDep, sender: EmailSenderDep, settings: AppSettings
) -> StaffAccessService:
    return StaffAccessService(session, redis, get_crypto(), sender, settings)


Access = Annotated[StaffAccessService, Depends(get_access_service)]


class AccessOut(BaseModel):
    """A staff member's own access: the facts the console's "Mon accès" page shows."""

    email: str
    nickname: str
    display_name: str
    role: str = Field(description="moderator | admin")
    email_code_on: bool = Field(description="true: signing in also asks for a code sent by e-mail")
    email_code_on_at: datetime | None
    password_changed_at: datetime | None
    first_sign_in: bool = Field(
        description="true: no earlier sign-in is logged before the one this session came from "
        "(the console then offers to turn the e-mail code on)"
    )

    @classmethod
    def of(cls, v: AccessView) -> "AccessOut":
        return cls(
            email=v.email,
            nickname=v.nickname,
            display_name=v.display_name,
            role=v.role,
            email_code_on=v.email_code_on,
            email_code_on_at=v.email_code_on_at,
            password_changed_at=v.password_changed_at,
            first_sign_in=v.first_sign_in,
        )


class CodeStartOut(BaseModel):
    expires_in: int = Field(description="seconds before the code expires")
    sent_to: str = Field(description="the account's e-mail, masked")


class CodeConfirmIn(BaseModel):
    code: str = Field(
        pattern=r"^\d{6}$", description="the 6-digit code sent by e-mail", examples=["123456"]
    )


class CodeOffIn(BaseModel):
    password: str = Field(min_length=1, max_length=128, description="the account's password")


class StaffPasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=1, max_length=128)


@router.get("/access", response_model=AccessOut, summary="My access (staff)")
async def get_my_access(staff: Staff, claims: Claims, svc: Access) -> AccessOut:
    """Moderator or admin, about their own account. E-mail, nickname, display name, rank,
    whether the e-mail code is on, when the password last changed, and whether this is the
    first sign-in.
    Errors: `401 unauthorized`, `403 forbidden`, `403 account_inactive`."""
    return AccessOut.of(await svc.view(staff, claims.session_id))


@router.post(
    "/email-code/start", response_model=CodeStartOut, summary="Turn on the e-mail code: send it"
)
async def start_email_code(staff: Staff, svc: Access) -> CodeStartOut:
    """Moderator or admin. Sends a 6-digit code to the account's e-mail (it replaces an earlier
    unused one). Finish with `POST /staff/me/email-code/confirm`.
    Errors: `403 forbidden`, `409 email_code_already_on`, `429 rate_limited` (too many codes
    sent this hour), `503 email_unavailable`."""
    ttl, sent_to = await svc.start_code(staff)
    await svc.s.commit()
    return CodeStartOut(expires_in=ttl, sent_to=sent_to)


@router.post(
    "/email-code/confirm", response_model=AccessOut, summary="Turn on the e-mail code: confirm it"
)
async def confirm_email_code(
    body: CodeConfirmIn, staff: Staff, claims: Claims, svc: Access
) -> AccessOut:
    """Moderator or admin. Checks the code and turns the e-mail code on (the e-mail counts as
    confirmed too; logged as `staff.email_code_on`). Returns the new access state.
    Errors: `403 forbidden`, `422 code_invalid` (wrong code, with `attempts_left`), `422
    code_expired` (no code asked for, expired, or too many tries: ask for a new one)."""
    view = await svc.confirm_code(staff, body.code, claims.session_id)
    await svc.s.commit()
    return AccessOut.of(view)


@router.post("/email-code/off", response_model=AccessOut, summary="Turn the e-mail code off")
async def turn_off_email_code(
    body: CodeOffIn, staff: Staff, claims: Claims, svc: Access
) -> AccessOut:
    """Moderator or admin. Turns the e-mail code off after the password is proven (logged as
    `staff.email_code_off`). Returns the new access state.
    Errors: `403 forbidden`, `400 wrong_password`, `429 rate_limited`."""
    view = await svc.turn_off_code(staff, body.password, claims.session_id)
    await svc.s.commit()
    return AccessOut.of(view)


@router.post("/password", response_model=AccessOut, summary="Change my password (staff)")
async def change_my_password(
    body: StaffPasswordChangeIn, staff: Staff, claims: Claims, svc: Access
) -> AccessOut:
    """Moderator or admin. Changes the password (the sign-up rules) and signs every other
    session out; this session stays. Returns the new access state.
    Errors: `403 forbidden`, `400 wrong_password`, `422 password_too_short` / `password_too_long` /
    `password_too_common` / `password_contains_personal` / `password_unchanged`, `429
    rate_limited`."""
    view = await svc.change_password(
        staff, body.current_password, body.new_password, claims.session_id
    )
    await svc.s.commit()
    return AccessOut.of(view)
