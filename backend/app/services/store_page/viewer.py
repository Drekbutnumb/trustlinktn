"""The reader's side of a store page (SPG-3, SPG-4): whether they follow the store, and "Vous et
cette boutique": their own orders and disputes with it.

Private to the reader, and nothing about other people: no buyer, no other reporter, no count of
anyone else's orders or disputes. Facts only: a status, a date, a reference.
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import (
    MyDisputeOut,
    MyDisputesOut,
    MyOrdersOut,
    PageMyOrderOut,
    PageViewerOut,
    YouAndStoreOut,
)
from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.commerce import Order, OrderStatus
from app.models.community import StoreFollow
from app.models.users import User
from app.services.catalogue.visibility import owns_store
from app.services.market_orders.common import mine
from app.services.public_disputes import PublicDisputes
from app.services.settings import get_setting
from app.services.store_page.common import PageStore, labels


def signed_out() -> PageViewerOut:
    return PageViewerOut(
        signed_in=False, follows=False, notify_products=False, is_owner=False, you_and_store=None
    )


async def my_orders(session: AsyncSession, user: User, store: PageStore, limit: int) -> MyOrdersOut:
    where = (Order.store_profile_id == store.id, mine(user))
    count = await session.scalar(select(func.count()).select_from(Order).where(*where))
    rows = (
        await session.execute(
            select(Order, OrderStatus)
            .join(OrderStatus, OrderStatus.code == Order.status)
            .where(*where)
            .order_by(Order.created_at.desc(), Order.id.desc())
            .limit(limit)
        )
    ).all()
    return MyOrdersOut(
        count=count or 0,
        items=[
            PageMyOrderOut(
                id=o.id,
                reference=o.reference,
                status=o.status,
                status_name=labels(s),
                created_at=o.created_at,
            )
            for o, s in rows
        ],
    )


async def my_disputes(
    session: AsyncSession,
    user: User,
    store: PageStore,
    limit: int,
    identifiers: list[uuid.UUID] | None = None,
) -> MyDisputesOut:
    """The reader's own claims about the store (also under its earlier names: `identifiers`, the
    store's, read here when the caller has not)."""
    if identifiers is None:
        identifiers = await PublicDisputes(session, get_crypto()).store_identifiers(store.profile)
    where = (
        Claim.claimant_user_id == user.id,
        Claim.direction == "buyer_to_seller",
        Claim.target_identifier_id.in_(identifiers),
        Claim.status != "removed_by_moderation",
    )
    count = await session.scalar(select(func.count()).select_from(Claim).where(*where))
    rows = await session.scalars(
        select(Claim).where(*where).order_by(Claim.created_at.desc(), Claim.id.desc()).limit(limit)
    )
    return MyDisputesOut(
        count=count or 0,
        items=[
            MyDisputeOut(
                id=c.id,
                title=c.title,
                state=c.status,
                case_number=c.case_number if c.visibility == "public" else None,
                created_at=c.created_at,
            )
            for c in rows
        ],
    )


async def you_and_store(
    session: AsyncSession,
    user: User,
    store: PageStore,
    identifiers: list[uuid.UUID] | None = None,
) -> YouAndStoreOut:
    limit = max(1, int(await get_setting(session, "store_page_you_and_store_max")))
    return YouAndStoreOut(
        orders=await my_orders(session, user, store, limit),
        disputes=await my_disputes(session, user, store, limit, identifiers),
    )


async def viewer_of(
    session: AsyncSession,
    user: User | None,
    store: PageStore,
    *,
    identifiers: list[uuid.UUID] | None = None,
) -> PageViewerOut:
    """The reader's own state on this page; `you_and_store` for a signed-in reader who is not the
    store's owner. `identifiers`: the store's (`facts.store_keys`), when the caller has them."""
    if user is None:
        return signed_out()
    follow = await session.scalar(
        select(StoreFollow).where(
            StoreFollow.user_id == user.id, StoreFollow.profile_id == store.id
        )
    )
    owner = await owns_store(session, user, store.id)
    return PageViewerOut(
        signed_in=True,
        follows=follow is not None,
        notify_products=bool(follow and follow.notify_products),
        is_owner=owner,
        you_and_store=None if owner else await you_and_store(session, user, store, identifiers),
        preview=store.preview,
    )
