import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.profile_schemas import (
    MonthCountOut,
    RecordAccountOut,
    RecordHowOut,
    RecordOrdersOut,
    RecordOut,
    RecordReportsOut,
    RecordViewOut,
    RecordViewPageOut,
    RecordViewStoreOut,
)
from app.core.crypto import IdentifierCrypto, get_crypto
from app.core.errors import AppError
from app.models.claims import Claim
from app.models.commerce import Order, OrderContactView
from app.models.identity import IdentifierLink
from app.models.ownership import OwnershipPeriod
from app.models.system import Lookup
from app.models.users import User
from app.services.identity.service import IdentityService
from app.services.lookup import moderator_reviewed
from app.services.market_orders.buyer_record import buyer_facts, same_buyer
from app.services.market_orders.common import store_lines
from app.services.paging import decode_cursor, encode_cursor, older_than
from app.services.public_disputes import answered_sql
from app.services.settings import get_setting

NO_STORE = "TrustLinkTN"


def record_number(user: User) -> str:
    return f"TL-{user.id.hex[-6:].upper()}"


class RecordService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto | None = None):
        self.s = session
        self.crypto = crypto or get_crypto()

    async def record(self, user: User, now: datetime | None = None) -> RecordOut:
        now = now or datetime.now(UTC)
        facts = await buyer_facts(
            self.s,
            identifier_id=user.phone_identifier_id,
            user_id=user.id,
            months=int(await get_setting(self.s, "profile_record_months")),
            now=now,
        )
        return RecordOut(
            record_number=record_number(user),
            as_of=now,
            account_state=RecordAccountOut(
                status="suspended" if user.status == "suspended" else "active",
                since=user.created_at,
                phone_confirmed=True,
                email_confirmed=user.email_verified_at is not None,
            ),
            orders=RecordOrdersOut(
                placed=facts.placed,
                confirmed=facts.confirmed,
                in_progress=facts.in_progress,
                finished=facts.finished,
                received=facts.received,
                said_received_median_hours=facts.said_received_median_hours,
                returned_or_refused=facts.returned_or_refused,
                not_picked_up=facts.not_picked_up,
                contested=facts.contested,
                by_month=[MonthCountOut(month=m, n=n) for m, n in facts.by_month],
            ),
            reports=await self.reports(user),
            how_it_went=RecordHowOut(good=facts.good, problem=facts.problem),
        )

    async def reports(self, user: User) -> RecordReportsOut:
        try:
            cluster_id = await IdentityService(self.s, self.crypto).cluster_id_of(
                user.phone_identifier_id
            )
        except AppError:
            return RecordReportsOut(reviewed=0, stores=0, answered=0)
        answered = answered_sql()
        rows = (
            await self.s.execute(
                select(Claim.claimant_user_id, answered)
                .join(
                    IdentifierLink,
                    and_(
                        IdentifierLink.identifier_id == Claim.target_identifier_id,
                        IdentifierLink.removed_at.is_(None),
                    ),
                )
                .where(
                    IdentifierLink.cluster_id == cluster_id,
                    Claim.direction == "seller_to_buyer",
                    Claim.visibility == "public",
                    Claim.status != "removed_by_moderation",
                    moderator_reviewed(),
                )
            )
        ).all()
        return RecordReportsOut(
            reviewed=len(rows),
            stores=len({claimant for claimant, _ in rows}),
            answered=sum(1 for _, replied in rows if replied),
        )

    async def views(
        self, user: User, cursor: str | None = None, limit: int = 20
    ) -> RecordViewPageOut:
        after = decode_cursor(cursor)
        rows = [
            *await self._order_views(user, after, limit),
            *await self._lookups(user, after, limit),
        ]
        rows.sort(key=lambda r: (r.at, r.id), reverse=True)
        page = rows[: limit + 1]
        items, more = page[:limit], len(page) > limit
        next_cursor = encode_cursor(items[-1].at, items[-1].id) if more and items else None
        return RecordViewPageOut(items=[_out(r) for r in items], next_cursor=next_cursor)

    async def _order_views(self, user: User, after, limit: int) -> list["_Row"]:
        stmt = (
            select(OrderContactView, Order.reference, Order.store_profile_id)
            .join(Order, Order.id == OrderContactView.order_id)
            .where(same_buyer(user.phone_identifier_id, user.id))
        )
        if after is not None:
            stmt = stmt.where(older_than(OrderContactView.created_at, OrderContactView.id, after))
        found = (
            await self.s.execute(
                stmt.order_by(OrderContactView.created_at.desc(), OrderContactView.id.desc()).limit(
                    limit + 1
                )
            )
        ).all()
        stores = await store_lines(self.s, [store_id for _, _, store_id in found])
        out = []
        for view, reference, store_id in found:
            line = stores.get(store_id)
            out.append(
                _Row(
                    id=view.id,
                    at=view.created_at,
                    why="order",
                    what=view.field,
                    order_reference=reference,
                    name=line.name if line else NO_STORE,
                    slug=line.slug if line else None,
                )
            )
        return out

    async def _lookups(self, user: User, after, limit: int) -> list["_Row"]:
        try:
            cluster_id = await IdentityService(self.s, self.crypto).cluster_id_of(
                user.phone_identifier_id
            )
        except AppError:
            return []
        stmt = select(Lookup).where(
            Lookup.result_cluster_id == cluster_id,
            Lookup.purpose == "buyer_check",
            Lookup.watermark_code.is_not(None),
            Lookup.user_id.is_not(None),
            Lookup.user_id != user.id,
        )
        if after is not None:
            stmt = stmt.where(older_than(Lookup.created_at, Lookup.id, after))
        found = list(
            await self.s.scalars(
                stmt.order_by(Lookup.created_at.desc(), Lookup.id.desc()).limit(limit + 1)
            )
        )
        stores = await self._stores_of({lk.user_id for lk in found if lk.user_id})
        out = []
        for lk in found:
            line = _store_at(stores.get(lk.user_id, []), lk.created_at)
            out.append(
                _Row(
                    id=lk.id,
                    at=lk.created_at,
                    why="buyer_report",
                    what="buyer_report",
                    order_reference=None,
                    name=line[0] if line else NO_STORE,
                    slug=line[1] if line else None,
                )
            )
        return out

    async def _stores_of(self, user_ids: set[uuid.UUID]) -> dict[uuid.UUID, list]:
        if not user_ids:
            return {}
        periods = list(
            await self.s.scalars(
                select(OwnershipPeriod)
                .where(OwnershipPeriod.user_id.in_(user_ids))
                .order_by(OwnershipPeriod.started_at.desc())
            )
        )
        lines = await store_lines(self.s, [p.profile_id for p in periods])
        out: dict[uuid.UUID, list] = {}
        for p in periods:
            line = lines.get(p.profile_id)
            if line is not None:
                out.setdefault(p.user_id, []).append((p.started_at, line.name, line.slug))
        return out


class _Row:
    __slots__ = ("at", "id", "name", "order_reference", "slug", "what", "why")

    def __init__(self, *, id, at, why, what, order_reference, name, slug):
        self.id, self.at, self.why, self.what = id, at, why, what
        self.order_reference, self.name, self.slug = order_reference, name, slug


def _store_at(periods: list, at: datetime):
    for started, name, slug in periods:
        if started <= at + timedelta(seconds=1):
            return name, slug
    return (periods[-1][1], periods[-1][2]) if periods else None


def _out(r: _Row) -> RecordViewOut:
    return RecordViewOut(
        id=r.id,
        store=RecordViewStoreOut(name=r.name, slug=r.slug),
        at=r.at,
        why=r.why,  # type: ignore[arg-type]
        what=r.what,  # type: ignore[arg-type]
        order_reference=r.order_reference,
    )
