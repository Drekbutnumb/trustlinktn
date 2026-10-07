"""The platform's staff members: the moderators and admins a ticket can be given to.

Staff only reads it. An account's facts here are its id, its public name and its role: never a
phone number, an e-mail or a full name. A suspended or deleted staff account is not listed (it can't
be given a ticket).
"""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.community.present import member_name
from app.services.permissions import STAFF_ROLES, is_staff


async def staff_members(session: AsyncSession, viewer: User) -> list[User]:
    """The active moderators and admins, by public name."""
    if not is_staff(viewer):
        raise ForbiddenError("moderators only")
    rows = await session.scalars(
        select(User).where(User.role_code.in_(sorted(STAFF_ROLES)), User.status == "active")
    )
    return sorted(rows, key=lambda u: (member_name(u).lower(), str(u.id)))
