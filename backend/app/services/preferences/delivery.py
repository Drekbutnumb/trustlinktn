"""Where one notification goes, by her choices (ACC-4): the bell, WhatsApp, e-mail, the phone app's
push, and when.

`plan_for(session, user_id, kind)` is what `notify_user` asks before it writes anything:

- a kind outside every group (and not `fixed`): the bell row only, as before (no query at all);
- a kind of a group: the bell unless she switched the group's `app` off (`disputes` cannot be:
  a dispute is always shown in the app), WhatsApp / e-mail / push when she left them on. E-mail
  needs a confirmed address; push needs a phone of hers registered with a live sign-in (and the
  setting `push_enabled`). Inside her quiet hours the outside messages (push too) get a
  `run_after` (the end of the quiet hours); the bell never waits;
- a `fixed` kind (the sign-in alert): the channels the data file names, sent at once even inside
  her quiet hours when the file says `ignores_quiet_hours` (a security alert);
- a kind a dedicated sender already tells outside the app (`claim.approved`, WhatsApp template of
  services/notifications.py): never sent twice (`own_sender`); the push still goes with the bell
  (`BELL_TWINS`: the dedicated sender never sends it).

A buyer and a store do not have the same groups: the audience is "store" when the account has a
verified store, else "buyer". Her choices are stored per group code, so a group both audiences
have (`orders`, `msgs`, `disputes`) is one set of choices.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import OutboxJob
from app.models.users import User
from app.services.permissions import has_verified_store
from app.services.preferences.choices import (
    channel_on,
    in_quiet_hours,
    quiet_hours_end,
    quiet_hours_of,
)
from app.services.preferences.events import JOB_TYPE
from app.services.preferences.groups import (
    BELL_TWINS,
    EXTERNAL_CHANNELS,
    Group,
    catalog,
    group_by_code,
    groups_for_kind,
)
from app.services.push.devices import reachable as push_reachable


@dataclass(frozen=True)
class Plan:
    app: bool = True  # write the bell row
    external: tuple[str, ...] = ()  # "whatsapp" / "email": send on these
    run_after: datetime | None = None  # quiet hours: the outside messages wait until then
    group: Group | None = None


async def audience_of(session: AsyncSession, user: User) -> str:
    return "store" if await has_verified_store(session, user) else "buyer"


def email_available(user: User) -> bool:
    """E-mail goes only to a confirmed address."""
    return user.email_verified_at is not None and user.email_encrypted is not None


async def _group_of(session: AsyncSession, user: User, kind: str) -> Group | None:
    """The group that covers `kind` for this account. A kind both audiences cover the same way
    needs no question; one that differs (a parcel not picked up is "orders" for the buyer and
    "returns" for the store) asks the account's audience."""
    by_audience = groups_for_kind(kind)
    candidates = [g for a, c in by_audience.items() if (g := group_by_code(a, c)) is not None]
    if not candidates:
        return None
    first = candidates[0]
    if all(
        (g.code, g.defaults, g.locked) == (first.code, first.defaults, first.locked)
        for g in candidates
    ):
        return first
    audience = await audience_of(session, user)
    return next((g for g in candidates if g.audience == audience), first)


async def plan_for(
    session: AsyncSession,
    user_id: uuid.UUID,
    kind: str,
    *,
    own_sender: bool = False,
    now: datetime | None = None,
) -> Plan:
    """The delivery plan of one notification (see the module docstring). `own_sender`: the caller
    is the dedicated sender of this kind (it asks which channels she left on)."""
    cat = catalog()
    fixed = cat.fixed.get(kind)
    if fixed is None and not groups_for_kind(kind):
        return Plan()
    with session.no_autoflush:  # a read in the middle of a caller's work flushes nothing
        user = await session.get(User, user_id)
        if user is None:
            return Plan()
        group = None if fixed is not None else await _group_of(session, user, kind)
    if user.status == "deleted":
        return Plan(group=group)
    if fixed is not None:
        wanted = {c: fixed.defaults[c] for c in ("app", *EXTERNAL_CHANNELS)}
    elif group is not None:
        wanted = {c: channel_on(user, group, c) for c in ("app", *EXTERNAL_CHANNELS)}
    else:  # pragma: no cover: a kind of the index always has a group
        return Plan()
    external = [c for c in EXTERNAL_CHANNELS if wanted[c]]
    if "email" in external and not email_available(user):
        external.remove("email")
    if kind in cat.own_sender and not own_sender:
        external = [c for c in external if c in BELL_TWINS]
    if "push" in external:
        with session.no_autoflush:
            if not await push_reachable(session, user_id, now=now):
                external.remove("push")  # no phone of hers signed in (or push is off): no job
    run_after = None
    quiet = quiet_hours_of(user)
    # The sign-in alert is a security alert: it never waits for the end of her quiet hours.
    if fixed is not None and fixed.ignores_quiet_hours:
        quiet = None
    if external and quiet is not None:
        when = now or datetime.now(UTC)
        if in_quiet_hours(quiet, when):
            run_after = quiet_hours_end(quiet, when)
    return Plan(app=wanted["app"], external=tuple(external), run_after=run_after, group=group)


def sentence_numbers(plan: Plan, kind: str, payload: dict | None) -> dict[str, int]:
    """The numbers of the payload that the kind's own sentence asks for (nothing else of the
    payload goes outside the app): whole numbers only, never a name or a text."""
    if plan.group is None or not payload:
        return {}
    return {
        name: payload[name]
        for name in plan.group.numbers_of(kind)
        if isinstance(payload.get(name), int) and not isinstance(payload[name], bool)
    }


def enqueue_external(
    session: AsyncSession,
    user_id: uuid.UUID,
    kind: str,
    plan: Plan,
    channels: tuple[str, ...] | None = None,
    numbers: dict[str, int] | None = None,
    url: str | None = None,
) -> int:
    """One outbox job per outside channel of the plan (or of `channels`), in the same transaction
    as the bell row; how many. The jobs of a plan inside quiet hours carry its `run_after`; the
    `numbers` (`sentence_numbers`) go with the job to fill the kind's own sentence; the push job
    carries `url`, the page the notification opens (services/push/links.py: ids only)."""
    channels = plan.external if channels is None else channels
    for channel in channels:
        payload = {
            "user_id": str(user_id),
            "kind": kind,
            "group": plan.group.code if plan.group else None,
            "audience": plan.group.audience if plan.group else None,
            "channel": channel,
        }
        if numbers:
            payload["numbers"] = numbers
        if channel == "push" and url:
            payload["url"] = url
        if plan.run_after is not None:
            payload["run_after"] = plan.run_after.astimezone(UTC).isoformat()
        session.add(OutboxJob(job_type=JOB_TYPE, payload=payload))
    return len(channels)
