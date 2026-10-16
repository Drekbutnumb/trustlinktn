"""Staff: leaked buyer reports (Modération > Rapports acheteurs).

Trace the watermark code of a buyer report (which account / store read it, when, which number,
how many checks that account made), revoke an account's buyer reports (a sanction the store is
told about and can appeal; staff give them back), and the queue of accounts whose buyer checks
far exceed their orders (the nightly scan). Logic in `services/buyer_reports/`.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from app.api.deps import DbSession, RedisDep, require_role
from app.core.crypto import get_crypto
from app.models.system import BuyerCheckFlag
from app.models.users import User, UserSanction
from app.services.buyer_reports import flags as flag_service
from app.services.buyer_reports import revoke as revoke_service
from app.services.buyer_reports.common import AccountNumbers
from app.services.buyer_reports.flags import FlagView
from app.services.buyer_reports.trace import trace
from app.services.market_orders.common import StoreLine
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1/moderation/buyer-reports", tags=["moderation: buyer reports"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


# ---------- schemas ----------


class BuyerReportAccountOut(BaseModel):
    id: uuid.UUID
    nickname: str | None
    role: str
    status: str

    @classmethod
    def of(cls, u: User | None) -> "BuyerReportAccountOut | None":
        return cls(id=u.id, nickname=u.nickname, role=u.role_code, status=u.status) if u else None


class BuyerReportStoreOut(BaseModel):
    profile_id: uuid.UUID
    name: str
    slug: str | None
    verification_kind: str | None

    @classmethod
    def of(cls, s: StoreLine | None) -> "BuyerReportStoreOut | None":
        if s is None:
            return None
        return cls(
            profile_id=s.profile_id,
            name=s.name,
            slug=s.slug,
            verification_kind=s.verification_kind,
        )


class BuyerCheckNumbersOut(BaseModel):
    window_days: int
    checks: int = Field(description="buyer reports shown in the window")
    numbers: int = Field(description="different numbers among them")
    orders: int = Field(description="the account's orders in the window (order book + Marché)")
    ratio: float = Field(description="checks / orders (at least 1 order)")
    checks_total: int = Field(description="buyer reports shown since the account exists")

    @classmethod
    def of(cls, n: AccountNumbers | None) -> "BuyerCheckNumbersOut | None":
        if n is None:
            return None
        return cls(
            window_days=n.window_days,
            checks=n.checks,
            numbers=n.numbers,
            orders=n.orders,
            ratio=n.ratio,
            checks_total=n.checks_total,
        )


class BuyerReportRevocationOut(BaseModel):
    sanction_id: uuid.UUID
    reason: str
    since: datetime
    until: datetime | None = Field(description="null: until staff give the reports back")
    lifted_at: datetime | None = None

    @classmethod
    def of(cls, s: UserSanction | None) -> "BuyerReportRevocationOut | None":
        if s is None:
            return None
        return cls(
            sanction_id=s.id,
            reason=s.reason,
            since=s.starts_at,
            until=s.ends_at,
            lifted_at=s.lifted_at,
        )


class BuyerReportTraceIn(BaseModel):
    code: str = Field(
        min_length=1,
        max_length=40,
        description="the code printed on the report",
        examples=["7F3A9C21"],
    )


class BuyerReportNumberOut(BaseModel):
    masked: str | None = Field(description="null: the number is not on file any more")
    identifier_id: uuid.UUID | None
    cluster_id: uuid.UUID | None = Field(description="its group (Modération > Identités)")


class BuyerReportTraceOut(BaseModel):
    found: bool
    code: str | None = Field(description="the code as stored (upper case, no spaces)")
    lookup_id: uuid.UUID | None = None
    checked_at: datetime | None = None
    account: BuyerReportAccountOut | None = None
    store: BuyerReportStoreOut | None = Field(default=None, description="the store it ran then")
    number: BuyerReportNumberOut | None = None
    same_number_checks: int = Field(default=0, description="its buyer reports on this number")
    numbers: BuyerCheckNumbersOut | None = None
    revocation: BuyerReportRevocationOut | None = Field(default=None, description="active now")
    flag_id: uuid.UUID | None = Field(default=None, description="an open flag of the scan")


class BuyerCheckFlagOut(BaseModel):
    id: uuid.UUID
    status: Literal["open", "cleared", "revoked"]
    created_at: datetime
    last_scan_at: datetime
    account: BuyerReportAccountOut | None
    store: BuyerReportStoreOut | None
    numbers: BuyerCheckNumbersOut
    revocation: BuyerReportRevocationOut | None = Field(
        description="the account's active revocation"
    )
    decided_at: datetime | None
    decided_by: BuyerReportAccountOut | None
    decision_reason: str | None
    sanction_id: uuid.UUID | None

    @classmethod
    def of(cls, v: FlagView) -> "BuyerCheckFlagOut":
        f = v.flag
        return cls(
            id=f.id,
            status=f.status,  # type: ignore[arg-type]
            created_at=f.created_at,
            last_scan_at=f.last_scan_at,
            account=BuyerReportAccountOut.of(v.account),
            store=BuyerReportStoreOut.of(v.store),
            numbers=BuyerCheckNumbersOut.of(v.numbers),  # type: ignore[arg-type]
            revocation=BuyerReportRevocationOut.of(v.revocation),
            decided_at=f.decided_at,
            decided_by=BuyerReportAccountOut.of(v.decided_by),
            decision_reason=f.decision_reason,
            sanction_id=f.sanction_id,
        )


class BuyerCheckThresholdsOut(BaseModel):
    days: int
    min_checks: int
    ratio: float


class BuyerCheckFlagsOut(BaseModel):
    items: list[BuyerCheckFlagOut]
    open: int = Field(description="flags waiting for a moderator")
    thresholds: BuyerCheckThresholdsOut


class BuyerReportReasonIn(BaseModel):
    reason: str = Field(min_length=5, max_length=1000, description="kept in the audit log")


class BuyerReportRevokeIn(BaseModel):
    reason: str = Field(
        min_length=5, max_length=1000, description="shown to the store (it can appeal)"
    )
    days: int | None = Field(default=None, ge=1, le=3650, description="empty = until given back")
    flag_id: uuid.UUID | None = Field(default=None, description="the flag this decides")


class BuyerReportRevokeOut(BaseModel):
    revocation: BuyerReportRevocationOut
    flag_id: uuid.UUID | None


async def _flag_out(session, flag: BuyerCheckFlag) -> BuyerCheckFlagOut:
    items, _ = await flag_service.list_flags(session, flag.status, limit=200)
    match = next((v for v in items if v.flag.id == flag.id), None)
    if match is None:  # older than the newest 200 of its state
        match = FlagView(
            flag,
            await session.get(User, flag.user_id),
            None,
            AccountNumbers(flag.window_days, flag.checks, flag.numbers, flag.orders, flag.checks),
            None,
            await session.get(User, flag.decided_by) if flag.decided_by else None,
        )
    return BuyerCheckFlagOut.of(match)


# ---------- routes ----------


@router.post("/trace", response_model=BuyerReportTraceOut, summary="Trace a buyer report's code")
async def trace_code(
    body: BuyerReportTraceIn, actor: Staff, session: DbSession
) -> BuyerReportTraceOut:
    """Moderator or admin. The code printed on a buyer report -> the account and store that read
    it, when, which number (masked; its group opens in Identités), how many checks the account
    made against its orders, and whether its buyer reports are revoked now. Every trace is in
    the audit log; an unknown code answers `found: false`.

    Errors: `403 forbidden`."""
    result = await trace(session, get_crypto(), actor, body.code)
    await session.commit()
    if result is None:
        return BuyerReportTraceOut(found=False, code=None)
    return BuyerReportTraceOut(
        found=True,
        code=result.lookup.watermark_code,
        lookup_id=result.lookup.id,
        checked_at=result.lookup.created_at,
        account=BuyerReportAccountOut.of(result.account),
        store=BuyerReportStoreOut.of(result.store),
        number=BuyerReportNumberOut(
            masked=result.number_masked,
            identifier_id=result.number_identifier_id,
            cluster_id=result.number_cluster_id,
        ),
        same_number_checks=result.same_number_checks,
        numbers=BuyerCheckNumbersOut.of(result.numbers),
        revocation=BuyerReportRevocationOut.of(result.revocation),
        flag_id=result.flag.id if result.flag else None,
    )


@router.get(
    "/flags", response_model=BuyerCheckFlagsOut, summary="Accounts whose checks exceed their orders"
)
async def list_buyer_check_flags(
    _: Staff,
    session: DbSession,
    status: Annotated[Literal["open", "cleared", "revoked"], Query()] = "open",
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> BuyerCheckFlagsOut:
    """Moderator or admin. What the nightly scan found: accounts whose buyer checks of the last
    days far exceed their orders (the thresholds come with the list), newest first.

    Errors: `403 forbidden`."""
    items, open_count = await flag_service.list_flags(session, status, limit)
    return BuyerCheckFlagsOut(
        items=[BuyerCheckFlagOut.of(v) for v in items],
        open=open_count,
        thresholds=BuyerCheckThresholdsOut(
            days=int(await get_setting(session, "buyer_check_flag_days")),
            min_checks=int(await get_setting(session, "buyer_check_flag_min_checks")),
            ratio=float(await get_setting(session, "buyer_check_flag_ratio")),
        ),
    )


@router.post("/flags/{flag_id}/clear", response_model=BuyerCheckFlagOut, summary="Clear a flag")
async def clear_buyer_check_flag(
    flag_id: uuid.UUID, body: BuyerReportReasonIn, actor: Staff, session: DbSession
) -> BuyerCheckFlagOut:
    """Moderator or admin, with a written reason (the checks were explained). The flag closes
    (kept); the scan does not raise it again for a while.

    Errors: `403 forbidden`, `404 not_found`, `409 flag_decided`, `422 reason_required`."""
    flag = await flag_service.clear(session, actor, flag_id, body.reason)
    out = await _flag_out(session, flag)
    await session.commit()
    return out


@router.post(
    "/accounts/{user_id}/revoke",
    response_model=BuyerReportRevokeOut,
    summary="Revoke buyer reports",
)
async def revoke_buyer_reports(
    user_id: uuid.UUID, body: BuyerReportRevokeIn, actor: Staff, session: DbSession, redis: RedisDep
) -> BuyerReportRevokeOut:
    """Moderator (regular accounts) or admin, with a written reason shown to the store. Its
    checks of a number show the store side only, never a buyer report, until staff give them back
    or `days` run out; the store is told and can appeal. An open flag of the account closes.

    Errors: `403 forbidden`, `403 admin_only`, `403 self_sanction`, `404 not_found`,
    `409 already_revoked`, `409 flag_decided`, `422 reason_required`."""
    sanction, flag = await revoke_service.revoke(
        session, redis, actor, user_id, body.reason, body.days, body.flag_id
    )
    await session.commit()
    return BuyerReportRevokeOut(
        revocation=BuyerReportRevocationOut.of(sanction),  # type: ignore[arg-type]
        flag_id=flag.id if flag else None,
    )


@router.post(
    "/accounts/{user_id}/restore",
    response_model=BuyerReportRevocationOut,
    summary="Give buyer reports back",
)
async def restore_buyer_reports(
    user_id: uuid.UUID, body: BuyerReportReasonIn, actor: Staff, session: DbSession, redis: RedisDep
) -> BuyerReportRevocationOut:
    """Moderator or admin, with a written reason (audit log). Lifts the active revocation: the
    store's checks show buyer reports again. Returns the lifted revocation.

    Errors: `403 forbidden`, `403 admin_only`, `409 not_revoked`, `422 reason_required`."""
    sanction = await revoke_service.restore(session, redis, actor, user_id, body.reason)
    await session.commit()
    return BuyerReportRevocationOut.of(sanction)  # type: ignore[return-value]
