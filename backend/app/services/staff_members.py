from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.community.present import member_name
from app.services.permissions import STAFF_ROLES, is_staff


async def staff_members(session: AsyncSession, viewer: User) -> list[User]:
    if not is_staff(viewer):
        raise ForbiddenError("moderators only")
    rows = await session.scalars(
        select(User).where(User.role_code.in_(sorted(STAFF_ROLES)), User.status == "active")
    )
    return sorted(rows, key=lambda u: (member_name(u).lower(), str(u.id)))
