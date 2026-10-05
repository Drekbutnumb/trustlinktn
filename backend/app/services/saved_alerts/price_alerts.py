"""Price alerts (SAV-3): a member saved a product, asked to be told if its price drops, and the
price is now under what it was when she saved it.

- She asks per product (`saved_details.alert_price`); the price when saved is
  `saved_details.price_at_save`. What a product costs now is the Marché's rule (`price_now`: the
  promotion price while it lasts). Only a product the Marché shows now, still on her saved list,
  for an active account.
- **Once per drop.** A drop is a lowering of the price in the product's history: a `price_changed`
  to a lower price, or a promotion that starts (`promo_started`); the last price event of the
  product must be one of these (a price that went back up is not a drop). A product with no such
  event but a price under the saved one is one drop, named by its price level. The daily run
  (`daily.py`) and the catalogue's `saved.price_check` job write an outbox row `saved.price_drop`
  for each drop not already written: that row is the memory, so a second run finds the drop
  already told, whatever her notification choices are (a drop she switched off in the app is not
  re-sent by WhatsApp the next day). A further drop of the same product is told again.
- The row's handler (`notify_price_drop`) tells her `saved.price_drop {product_id, price_now,
  price_at_save}` (prices as three-decimal text): it checks again that the product is still shown,
  still saved with the alert on and still under the saved price, so a price that went back up in
  the meantime tells nobody.

Facts only: "the price dropped" is the words of the app; a number is never called a good deal.
"""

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
    key: str  # which drop it is: "event:<history event id>" or "level:<price>"


def _lowering(event: ProductEvent) -> bool:
    """The history event lowered the price (a promotion always does; a change by its two prices)."""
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
    """Every saved product with a price alert that costs less now than when it was saved (all, or
    among `product_ids`), each with the drop it is. Nothing is written."""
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
            continue  # the last move of the price was a rise: not a drop
        drops.append(Drop(user_id, product_id, money(current), money(at_save), key))
    return drops


async def already_written(session: AsyncSession, product_ids: list[uuid.UUID]) -> set[tuple]:
    """(user, product, drop) of the `saved.price_drop` rows already written for these products."""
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
    """Writes the outbox row of every drop not written yet (the handler tells her). Idempotent: a
    second run writes nothing for the same drops. How many rows."""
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
    """The outbox row's handler: tells her if the drop still holds (see the module docstring).
    `drop`: the drop the row is about; when the price has moved again since, the newer drop has
    its own row and this one tells nobody. True when she was told (with the price of now)."""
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
    """What a product costs now, in Python (the SQL twin is `price_now`)."""
    if promo_is_live(product):
        return money(product.promo_price)
    return money(product.price)
