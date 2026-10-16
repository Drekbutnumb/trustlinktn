"""The notification settings of the settings page (ACC-4): read the mixing desk, change it.

`GET /me/notification-settings` lists the groups of her audience (a buyer's or a store's:
services/preferences/groups.py) with the channels of each (the bell, WhatsApp, e-mail, push), which
channels exist for her (`email` only with a confirmed address, `push` only with a phone of the app
signed in and registered) and her quiet hours. `PUT` changes some of it. The choices
are applied by `notify_user` and the senders (services/preferences/delivery.py): this module only
reads and writes them.

Errors: `422 unknown_group` (not a group of her audience), `422 unknown_channel`,
`422 locked_channel` (a dispute is always shown in the app: `disputes.app` stays on),
`422 invalid_quiet_hours` (start and end must differ).
"""

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.preferences_schemas import (
    NotificationChannelOut,
    NotificationGroupOut,
    NotificationSettingsIn,
    NotificationSettingsOut,
    QuietHoursOut,
)
from app.core.errors import ValidationFailedError
from app.models.users import User
from app.services.preferences.choices import (
    QuietHours,
    channel_on,
    quiet_hours_of,
    write_choices,
)
from app.services.preferences.delivery import audience_of, email_available
from app.services.preferences.groups import CHANNELS, group_by_code, groups_of
from app.services.push.devices import reachable as push_reachable


class LockedChannelError(ValidationFailedError):
    code = "locked_channel"


class NotificationSettingsService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def get(self, user: User) -> NotificationSettingsOut:
        audience = await audience_of(self.s, user)
        quiet = quiet_hours_of(user)
        available = {
            "email": email_available(user),
            "push": await push_reachable(self.s, user.id),
        }
        return NotificationSettingsOut(
            audience=audience,  # type: ignore[arg-type]
            channels=[
                NotificationChannelOut(
                    code=code,  # type: ignore[arg-type]
                    available=available.get(code, True),
                )
                for code in CHANNELS
            ],
            groups=[
                NotificationGroupOut(
                    code=g.code,
                    app=channel_on(user, g, "app"),
                    whatsapp=channel_on(user, g, "whatsapp"),
                    email=channel_on(user, g, "email"),
                    push=channel_on(user, g, "push"),
                    locked=list(g.locked),  # type: ignore[arg-type]
                )
                for g in groups_of(audience)
            ],
            quiet_hours=QuietHoursOut(start=quiet.start, end=quiet.end) if quiet else None,
        )

    async def update(self, user: User, body: NotificationSettingsIn) -> NotificationSettingsOut:
        """Changes what was sent (all or nothing: the whole body is checked first). The caller
        commits."""
        audience = await audience_of(self.s, user)
        changes: dict[str, dict[str, bool]] = {}
        for code, channels in (body.groups or {}).items():
            group = group_by_code(audience, code)
            if group is None:
                raise ValidationFailedError("not a notification group", code="unknown_group")
            for channel, on in channels.items():
                if channel not in CHANNELS:
                    raise ValidationFailedError("not a channel", code="unknown_channel")
                if channel in group.locked and not on:
                    raise LockedChannelError(
                        f"{code} is always shown in the {channel}: it cannot be switched off"
                    )
            changes[code] = dict(channels)
        quiet: QuietHours | None = None
        set_quiet = "quiet_hours" in body.model_fields_set
        if set_quiet and body.quiet_hours is not None:
            if body.quiet_hours.start == body.quiet_hours.end:
                raise ValidationFailedError(
                    "the quiet hours must start and end at different hours",
                    code="invalid_quiet_hours",
                )
            quiet = QuietHours(body.quiet_hours.start, body.quiet_hours.end)
        write_choices(user, changes, quiet=quiet, set_quiet=set_quiet)
        await self.s.flush()
        return await self.get(user)
