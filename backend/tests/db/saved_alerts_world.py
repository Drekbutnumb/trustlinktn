import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.models.catalogue import Product, ProductEvent
from app.models.community import Reaction
from app.models.images import Notification
from app.models.saved import SavedDetail
from app.models.system import OutboxJob
from app.services import outbox
from app.services.saved_alerts import jobs as saved_jobs

SEARCHES = "/api/v1/me/saved/searches"
WATCH = "/api/v1/me/saved/watch"
SAVES_WEEK = "/api/v1/me/store/saves-week"


def uid(value) -> uuid.UUID:
    return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))


async def save_product(
    session,
    user_id,
    product: Product,
    *,
    alert: bool = True,
    price_at_save: str | None = None,
    saved_at: datetime | None = None,
    detail: bool = True,
) -> None:
    session.add(
        Reaction(
            user_id=uid(user_id),
            target_type="product",
            target_id=product.id,
            kind="save",
            **({"created_at": saved_at} if saved_at else {}),
        )
    )
    if detail:
        session.add(
            SavedDetail(
                user_id=uid(user_id),
                target_type="product",
                target_id=product.id,
                price_at_save=Decimal(price_at_save or product.price),
                alert_price=alert,
            )
        )
    await session.commit()


async def change_price(session, product: Product, new: str, *, when: datetime | None = None):
    old = product.price
    await session.execute(
        update(Product).where(Product.id == product.id).values(price=Decimal(new))
    )
    session.add(
        ProductEvent(
            product_id=product.id,
            kind="price_changed",
            data={"old": f"{old:.3f}", "new": f"{Decimal(new):.3f}"},
            **({"created_at": when} if when else {}),
        )
    )
    await session.commit()
    await session.refresh(product)


async def start_promo(session, product: Product, promo_price: str, days: int = 5) -> None:
    await session.execute(
        update(Product)
        .where(Product.id == product.id)
        .values(
            promo_price=Decimal(promo_price),
            promo_ends_at=datetime.now(UTC) + timedelta(days=days),
        )
    )
    session.add(
        ProductEvent(
            product_id=product.id,
            kind="promo_started",
            data={"price": f"{product.price:.3f}", "promo_price": f"{Decimal(promo_price):.3f}"},
        )
    )
    await session.commit()
    await session.refresh(product)


async def end_promo(session, product: Product) -> None:
    await session.execute(
        update(Product).where(Product.id == product.id).values(promo_price=None, promo_ends_at=None)
    )
    session.add(ProductEvent(product_id=product.id, kind="promo_ended", data={}))
    await session.commit()
    await session.refresh(product)


async def published_at(session, product: Product, when: datetime) -> None:
    await session.execute(update(Product).where(Product.id == product.id).values(published_at=when))
    await session.commit()


async def notices(session, user_id, kind: str | None = None) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == uid(user_id))
    if kind:
        stmt = stmt.where(Notification.kind == kind)
    return list(await session.scalars(stmt.order_by(Notification.created_at, Notification.id)))


async def rows_of(session, job_type: str) -> list[OutboxJob]:
    return list(
        await session.scalars(
            select(OutboxJob).where(OutboxJob.job_type == job_type).order_by(OutboxJob.created_at)
        )
    )


async def drain(engine, session) -> list[str]:
    factory = async_sessionmaker(engine, expire_on_commit=False)
    functions = {f.__name__: f for f in saved_jobs.FUNCTIONS}
    ran: list[str] = []

    async def enqueue(function, _job_id=None, **kwargs):
        if function in functions:
            ran.append(function)
            await functions[function]({"session_factory": factory}, **kwargs)

    await outbox.dispatch(session, enqueue)
    await session.commit()
    return ran
