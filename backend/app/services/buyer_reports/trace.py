"""Trace a code: the watermark printed on a buyer report -> who read it.

`trace(code)` finds the lookup that showed the report (`lookups.watermark_code`) and tells staff:
the account that checked and the store it ran then, when, which number (masked: the number's
group opens in "Identités" for the rest), how many times this account checked that number, and
its buyer checks against its orders over the trace window. The answer also says whether its buyer
reports are revoked now and whether a flag of the nightly scan waits for it. Every trace is in
the audit log (who traced which code). A code that matches nothing answers None.
"""

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.identity import Identifier, IdentifierLink
from app.models.system import BuyerCheckFlag, Lookup
from app.models.users import User, UserSanction
from app.services.audit import audit
from app.services.buyer_reports.common import (
    AccountNumbers,
    account_numbers,
    shown_reports,
    store_at,
)
from app.services.identity.normalize import mask_phone
from app.services.market_orders.common import StoreLine
from app.services.permissions import BUYER_CHECKS_REVOKED
from app.services.sanctions import is_active
from app.services.settings import get_setting

_CODE = re.compile(r"^[0-9A-Z]{4,16}$")


def clean_code(raw: str | None) -> str | None:
    """What staff typed (spaces, dashes, lower case, a leading #) -> the stored form, or None."""
    code = re.sub(r"[\s\-#·.]", "", (raw or "")).upper()
    return code if _CODE.match(code) else None


@dataclass
class TraceResult:
    lookup: Lookup
    account: User | None
    store: StoreLine | None  # the store the account ran when it checked
    number_masked: str | None  # None: the number is not on file any more
    number_identifier_id: uuid.UUID | None
    number_cluster_id: uuid.UUID | None
    same_number_checks: int  # this account's buyer reports on this number, all time
    numbers: AccountNumbers | None
    revocation: UserSanction | None  # active now
    flag: BuyerCheckFlag | None  # open now


async def trace(
    session: AsyncSession, crypto: IdentifierCrypto, actor: User, raw_code: str
) -> TraceResult | None:
    code = clean_code(raw_code)
    audit(session, actor.id, "buyer_report.traced", "watermark", code or "-", {"typed": bool(code)})
    await session.flush()
    if code is None:
        return None
    lookup = await session.scalar(
        select(Lookup)
        .where(Lookup.watermark_code == code)
        .order_by(Lookup.created_at.desc())
        .limit(1)
    )
    if lookup is None:
        return None
    account = await session.get(User, lookup.user_id) if lookup.user_id else None
    ident = await session.scalar(
        select(Identifier).where(
            Identifier.type_code == "phone", Identifier.value_hmac == lookup.query_hmac
        )
    )
    cluster_id = None
    masked = None
    if ident is not None:
        masked = mask_phone(crypto.decrypt(ident.value_encrypted, aad="phone"))
        cluster_id = await session.scalar(
            select(IdentifierLink.cluster_id).where(
                IdentifierLink.identifier_id == ident.id, IdentifierLink.removed_at.is_(None)
            )
        )
    same = 0
    numbers = revocation = flag = store = None
    if account is not None:
        same = int(
            await session.scalar(
                select(func.count())
                .select_from(Lookup)
                .where(
                    *shown_reports(),
                    Lookup.user_id == account.id,
                    Lookup.query_hmac == lookup.query_hmac,
                )
            )
            or 0
        )
        now = datetime.now(UTC)
        days = int(await get_setting(session, "buyer_report_trace_days"))
        numbers = await account_numbers(session, account.id, now, days)
        revocation = await active_revocation(session, account.id)
        flag = await session.scalar(
            select(BuyerCheckFlag).where(
                BuyerCheckFlag.user_id == account.id, BuyerCheckFlag.status == "open"
            )
        )
        store = await store_at(session, account.id, lookup.created_at)
    return TraceResult(
        lookup=lookup,
        account=account,
        store=store,
        number_masked=masked,
        number_identifier_id=ident.id if ident else None,
        number_cluster_id=cluster_id,
        same_number_checks=same,
        numbers=numbers,
        revocation=revocation,
        flag=flag,
    )


async def active_revocation(session: AsyncSession, user_id: uuid.UUID) -> UserSanction | None:
    """The account's active `buyer_checks_revoked` sanction (the newest), if any."""
    rows = await session.scalars(
        select(UserSanction)
        .where(UserSanction.user_id == user_id, UserSanction.kind == BUYER_CHECKS_REVOKED)
        .order_by(UserSanction.created_at.desc())
    )
    now = datetime.now(UTC)
    return next((s for s in rows if is_active(s, now)), None)
