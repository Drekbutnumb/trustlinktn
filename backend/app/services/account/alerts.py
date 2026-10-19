import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.users import Device, User
from app.services.account.devices import describe_device
from app.services.inbox import notify_user
from app.services.settings import get_setting

SECURITY_KEY = "security"
ALERT_KEY = "alert_new_sign_in"
KIND = "account.new_sign_in"


async def alert_enabled(s: AsyncSession, user: User) -> bool:
    chosen = ((user.preferences or {}).get(SECURITY_KEY) or {}).get(ALERT_KEY)
    if isinstance(chosen, bool):
        return chosen
    return bool(await get_setting(s, "security_alert_new_sign_in_default"))


def set_alert(user: User, on: bool) -> None:
    prefs: dict[str, Any] = dict(user.preferences or {})
    prefs[SECURITY_KEY] = {**(prefs.get(SECURITY_KEY) or {}), ALERT_KEY: on}
    user.preferences = prefs


async def alert_new_device(s: AsyncSession, user_id: uuid.UUID, device: Device) -> bool:
    others = await s.scalar(
        select(func.count())
        .select_from(Device)
        .where(Device.user_id == user_id, Device.id != device.id)
    )
    if not others:
        return False
    user = await s.get(User, user_id)
    if user is None or not await alert_enabled(s, user):
        return False
    info = describe_device(device.platform, device.user_agent)
    await notify_user(s, user_id, KIND, {"device": info.as_payload()})
    return True
