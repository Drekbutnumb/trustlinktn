import uuid
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import and_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product, ProductEvent
from app.models.community import Reaction
from app.models.saved import SavedDetail
from app.models.system import OutboxJob
from app.models.users import User
from app.services.catalogue.cards import money
from app.services.catalogue.visibility import price_now, promo_is_live, public_clause
from app.services.inbox import notify_user

KIND = "saved.price_drop"
PRICE_EVENTS = ("price_changed", "promo_started", "promo_ended")


@dataclass(frozen=True)
class Drop:
    user_id: uuid.UUID
    product_id: uuid.UUID
    price_now: Decimal
    price_at_save: Decimal
    key: str


def _lowering(event: ProductEvent) -> bool:
    if event.kind == "promo_started":
        return True
    if event.kind == "price_changed":
        old, new = money(event.data.get("old")), money(event.data.get("new"))
        return old is not None and new is not None and new < old
    return False


async def _latest_price_events(
    session: AsyncSession, product_ids: list[uuid.UUID]
) -> dict[uuid.UUID, ProductEvent]:
    rows = await session.scalars(
        select(ProductEvent)
        .ext(distinct_on(ProductEvent.product_id))
        .where(ProductEvent.product_id.in_(product_ids), ProductEvent.kind.in_(PRICE_EVENTS))
        .order_by(ProductEvent.product_id, ProductEvent.created_at.desc(), ProductEvent.id.desc())
    )
    return {e.product_id: e for e in rows}


async def find_drops(
    session: AsyncSession, product_ids: list[uuid.UUID] | None = None
) -> list[Drop]:
    now = price_now()
    stmt = (
        select(SavedDetail.user_id, SavedDetail.target_id, SavedDetail.price_at_save, now)
        .join(Product, Product.id == SavedDetail.target_id)
        .join(User, User.id == SavedDetail.user_id)
        .join(
            Reaction,
            and_(
                Reaction.user_id == SavedDetail.user_id,
                Reaction.target_type == "product",
                Reaction.target_id == SavedDetail.target_id,
                Reaction.kind == "save",
            ),
        )
        .where(
            SavedDetail.target_type == "product",
            SavedDetail.alert_price.is_(True),
            SavedDetail.price_at_save.is_not(None),
            User.status == "active",
            public_clause(),
            now < SavedDetail.price_at_save,
        )
        .order_by(SavedDetail.created_at, SavedDetail.id)
    )
    if product_ids is not None:
        if not product_ids:
            return []
        stmt = stmt.where(SavedDetail.target_id.in_(product_ids))
    rows = (await session.execute(stmt)).all()
    if not rows:
        return []
    latest = await _latest_price_events(session, list({r[1] for r in rows}))
    drops = []
    for user_id, product_id, at_save, current in rows:
        event = latest.get(product_id)
        if event is None:
            key = f"level:{money(current)}"
        elif _lowering(event):
            key = f"event:{event.id}"
        else:
            continue
        drops.append(Drop(user_id, product_id, money(current), money(at_save), key))
    return drops


async def already_written(session: AsyncSession, product_ids: list[uuid.UUID]) -> set[tuple]:
    rows = await session.scalars(
        select(OutboxJob.payload).where(
            OutboxJob.job_type == KIND,
            OutboxJob.payload["product_id"].astext.in_([str(p) for p in product_ids]),
        )
    )
    return {(p["user_id"], p["product_id"], p["drop"]) for p in rows}


async def queue_price_drops(
    session: AsyncSession, product_ids: list[uuid.UUID] | None = None
) -> int:
    drops = await find_drops(session, product_ids)
    if not drops:
        return 0
    done = await already_written(session, list({d.product_id for d in drops}))
    written = 0
    for d in drops:
        mark = (str(d.user_id), str(d.product_id), d.key)
        if mark in done:
            continue
        session.add(
            OutboxJob(
                job_type=KIND,
                payload={
                    "user_id": mark[0],
                    "product_id": mark[1],
                    "price_now": str(d.price_now),
                    "price_at_save": str(d.price_at_save),
                    "drop": d.key,
                },
            )
        )
        done.add(mark)
        written += 1
    await session.flush()
    return written


async def notify_price_drop(
    session: AsyncSession, user_id: uuid.UUID, product_id: uuid.UUID, drop: str | None = None
) -> bool:
    mine = [
        d
        for d in await find_drops(session, [product_id])
        if d.user_id == user_id and (drop is None or d.key == drop)
    ]
    if not mine:
        return False
    drop = mine[0]
    await notify_user(
        session,
        user_id,
        KIND,
        {
            "product_id": str(product_id),
            "price_now": str(drop.price_now),
            "price_at_save": str(drop.price_at_save),
        },
    )
    return True


def current_price(product: Product) -> Decimal | None:
    if promo_is_live(product):
        return money(product.promo_price)
    return money(product.price)
