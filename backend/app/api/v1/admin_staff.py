"""The platform's staff members (moderators and admins), for staff: who a ticket can be given to.

- `GET /admin/staff`: the active moderators and admins (id, public name, role), never a phone.

Logic: app/services/staff_members.py.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.deps import DbSession, require_role
from app.models.users import User
from app.services.community.present import member_name
from app.services.staff_members import staff_members

router = APIRouter(prefix="/api/v1/admin", tags=["moderation: users"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


class StaffMemberOut(BaseModel):
    """A moderator or an admin. Never a phone number, an e-mail or a full name."""

    id: uuid.UUID
    nickname: str = Field(description="the public name (a stable pseudonym when it has none)")
    role: str = Field(description="roles code: moderator | admin")


@router.get("/staff", response_model=list[StaffMemberOut], summary="The staff members")
async def list_staff_members(viewer: Staff, session: DbSession) -> list[StaffMemberOut]:
    """Moderator or admin. The active moderators and admins, by public name (yourself included):
    the people a ticket can be given to (`POST /admin/tickets/{id}/assign`).

    Errors: `403 forbidden`."""
    return [
        StaffMemberOut(id=u.id, nickname=member_name(u), role=u.role_code)
        for u in await staff_members(session, viewer)
    ]
