"""The nightly scan of buyer checks, and the staff queue it fills.

`scan()` (the nightly job, through the outbox): for each account that was shown buyer reports in
the last `buyer_check_flag_days`, its checks are compared with its orders of the same days (order
book and Marché). At least `buyer_check_flag_min_checks` checks and more than
`buyer_check_flag_ratio` times its orders (at least 1) -> a flag waits for a moderator. One open
flag per account: a later scan refreshes its numbers. Never raised for an account whose buyer
reports are revoked now, nor again within `buyer_check_flag_cooldown_days` after a moderator
cleared one. A flag is a fact for staff, never shown to anyone else, never a label.

A moderator clears a flag (written reason: the checks were explained) or revokes the account's
buyer reports (`revoke.py`, which closes the flag as `revoked`). Decided flags stay (history).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.system import BuyerCheckFlag, Lookup
from app.models.users import User, UserSanction
from app.services.audit import audit
from app.services.buyer_reports.common import (
    AccountNumbers,
    account_numbers,
    shown_reports,
    store_at,
)
from app.services.buyer_reports.revoke import RevocationStateError
from app.services.buyer_reports.trace import active_revocation
from app.services.identity.staff import clean_reason
from app.services.market_orders.common import StoreLine, store_lines
from app.services.settings import get_setting

STATUSES = ("open", "cleared", "revoked")


@dataclass
class FlagView:
    flag: BuyerCheckFlag
    account: User | None
    store: StoreLine | None
    numbers: AccountNumbers  # as the last scan counted them
    revocation: UserSanction | None
    decided_by: User | None


async def over_threshold(session: AsyncSession, numbers: AccountNumbers) -> bool:
    min_checks = int(await get_setting(session, "buyer_check_flag_min_checks"))
    ratio = float(await get_setting(session, "buyer_check_flag_ratio"))
    return numbers.checks >= min_checks and numbers.checks > ratio * max(numbers.orders, 1)


async def scan(session: AsyncSession, now: datetime | None = None) -> int:
    """Flags (or refreshes) the accounts over the threshold. Returns the new flags."""
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "buyer_check_flag_days"))
    min_checks = int(await get_setting(session, "buyer_check_flag_min_checks"))
    cooldown = int(await get_setting(session, "buyer_check_flag_cooldown_days"))
    since = now - timedelta(days=days)
    candidates = list(
        await session.scalars(
            select(Lookup.user_id)
            .where(*shown_reports(), Lookup.created_at >= since)
            .group_by(Lookup.user_id)
            .having(func.count() >= min_checks)
        )
    )
    created = 0
    for user_id in candidates:
        numbers = await account_numbers(session, user_id, now, days)
        open_flag = await session.scalar(
            select(BuyerCheckFlag)
            .where(BuyerCheckFlag.user_id == user_id, BuyerCheckFlag.status == "open")
            .with_for_update()
        )
        if open_flag is not None:  # still waiting: the newest numbers
            _count(open_flag, numbers, now)
            continue
        if not await over_threshold(session, numbers):
            continue
        if await active_revocation(session, user_id) is not None:
            continue
        cleared = await session.scalar(
            select(BuyerCheckFlag.id).where(
                BuyerCheckFlag.user_id == user_id,
                BuyerCheckFlag.status == "cleared",
                BuyerCheckFlag.decided_at >= now - timedelta(days=cooldown),
            )
        )
        if cleared is not None:
            continue
        store = await store_at(session, user_id, now)
        flag = BuyerCheckFlag(
            user_id=user_id,
            store_profile_id=store.profile_id if store else None,
            status="open",
        )
        _count(flag, numbers, now)
        session.add(flag)
        created += 1
    await session.flush()
    return created


def _count(flag: BuyerCheckFlag, numbers: AccountNumbers, now: datetime) -> None:
    flag.window_days = numbers.window_days
    flag.checks, flag.numbers, flag.orders = numbers.checks, numbers.numbers, numbers.orders
    flag.last_scan_at = now


async def list_flags(
    session: AsyncSession, status: str = "open", limit: int = 50
) -> tuple[list[FlagView], int]:
    """The flags of one state, newest first, and how many are open."""
    status = status if status in STATUSES else "open"
    flags = list(
        await session.scalars(
            select(BuyerCheckFlag)
            .where(BuyerCheckFlag.status == status)
            .order_by(BuyerCheckFlag.created_at.desc(), BuyerCheckFlag.id.desc())
            .limit(min(max(limit, 1), 200))
        )
    )
    open_count = int(
        await session.scalar(
            select(func.count()).select_from(BuyerCheckFlag).where(BuyerCheckFlag.status == "open")
        )
        or 0
    )
    people = {f.user_id for f in flags} | {f.decided_by for f in flags if f.decided_by}
    users = (
        {u.id: u for u in await session.scalars(select(User).where(User.id.in_(people)))}
        if people
        else {}
    )
    stores = await store_lines(session, [f.store_profile_id for f in flags if f.store_profile_id])
    out = []
    for f in flags:
        out.append(
            FlagView(
                flag=f,
                account=users.get(f.user_id),
                store=stores.get(f.store_profile_id) if f.store_profile_id else None,
                numbers=AccountNumbers(f.window_days, f.checks, f.numbers, f.orders, f.checks),
                revocation=await active_revocation(session, f.user_id),
                decided_by=users.get(f.decided_by) if f.decided_by else None,
            )
        )
    return out, open_count


async def clear(
    session: AsyncSession, actor: User, flag_id: uuid.UUID, reason: str
) -> BuyerCheckFlag:
    """A moderator found the checks explained: the flag closes (kept, with the reason)."""
    why = clean_reason(reason)
    flag = await session.get(BuyerCheckFlag, flag_id, with_for_update=True)
    if flag is None:
        raise NotFoundError("flag not found")
    if flag.status != "open":
        raise RevocationStateError("this flag was already decided", code="flag_decided")
    flag.status = "cleared"
    flag.decided_at = datetime.now(UTC)
    flag.decided_by = actor.id
    flag.decision_reason = why
    audit(
        session,
        actor.id,
        "buyer_check_flag.cleared",
        "buyer_check_flag",
        flag.id,
        {"reason": why, "user_id": str(flag.user_id)},
    )
    await session.flush()
    return flag
