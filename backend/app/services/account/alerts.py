"""The alert on a new sign-in (ACC-6): a sign-in from a device the account never used tells her.

The switch lives in `users.preferences["security"]["alert_new_sign_in"]`; it is on until she turns
it off (setting `security_alert_new_sign_in_default`). A device is "new" when its row is created
and the account already had another one: the first device of an account (the sign-up) and a
sign-in without a device key (nothing to recognise) never alert. The alert is a bell notification
`account.new_sign_in {device: {platform, browser, system}}`: no address, no time zone, no token.

This module is called from the sign-in itself (`AuthService._upsert_device`), so it imports no
auth code.
"""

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
    """Her choice, or the default while she never chose."""
    chosen = ((user.preferences or {}).get(SECURITY_KEY) or {}).get(ALERT_KEY)
    if isinstance(chosen, bool):
        return chosen
    return bool(await get_setting(s, "security_alert_new_sign_in_default"))


def set_alert(user: User, on: bool) -> None:
    """Writes her choice (a new dict, so the JSONB change is seen; the caller commits)."""
    prefs: dict[str, Any] = dict(user.preferences or {})
    prefs[SECURITY_KEY] = {**(prefs.get(SECURITY_KEY) or {}), ALERT_KEY: on}
    user.preferences = prefs


async def alert_new_device(s: AsyncSession, user_id: uuid.UUID, device: Device) -> bool:
    """A device row was just created at a sign-in: tell her if it is not her first one and the
    switch is on. Returns whether the bell was written (no commit: the sign-in's own)."""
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
