from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from app.core.tz import TUNIS
from app.models.users import User
from app.services.preferences.groups import Group

PREF_KEY = "notifications"


@dataclass(frozen=True)
class QuietHours:
    start: int
    end: int


def _valid_hour(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 23


def stored(user: User) -> dict[str, Any]:
    value = (user.preferences or {}).get(PREF_KEY)
    return value if isinstance(value, dict) else {}


def stored_groups(user: User) -> dict[str, dict[str, bool]]:
    groups = stored(user).get("groups")
    return groups if isinstance(groups, dict) else {}


def channel_on(user: User, group: Group, channel: str) -> bool:
    if channel in group.locked:
        return True
    chosen = stored_groups(user).get(group.code)
    value = chosen.get(channel) if isinstance(chosen, dict) else None
    return value if isinstance(value, bool) else group.defaults[channel]


def quiet_hours_of(user: User) -> QuietHours | None:
    value = stored(user).get("quiet_hours")
    if not isinstance(value, dict):
        return None
    start, end = value.get("start"), value.get("end")
    if not (_valid_hour(start) and _valid_hour(end)) or start == end:
        return None
    return QuietHours(start, end)


def in_quiet_hours(quiet: QuietHours, now: datetime) -> bool:
    hour = now.astimezone(TUNIS).hour
    if quiet.start < quiet.end:
        return quiet.start <= hour < quiet.end
    return hour >= quiet.start or hour < quiet.end


def quiet_hours_end(quiet: QuietHours, now: datetime) -> datetime:
    local = now.astimezone(TUNIS)
    end = local.replace(hour=quiet.end, minute=0, second=0, microsecond=0)
    if end <= local:
        end += timedelta(days=1)
    return end.astimezone(UTC)


def write_choices(
    user: User,
    groups: dict[str, dict[str, bool]] | None = None,
    *,
    quiet: QuietHours | None = None,
    set_quiet: bool = False,
) -> None:
    current = dict(stored(user))
    merged = {code: dict(v) for code, v in stored_groups(user).items() if isinstance(v, dict)}
    for code, channels in (groups or {}).items():
        merged.setdefault(code, {}).update(channels)
    current["groups"] = merged
    if set_quiet:
        if quiet is None:
            current.pop("quiet_hours", None)
        else:
            current["quiet_hours"] = {"start": quiet.start, "end": quiet.end}
    user.preferences = {**(user.preferences or {}), PREF_KEY: current}
