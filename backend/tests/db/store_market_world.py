"""Data for the tests of a store's market tab, watch and stock (section 9b, part B): open verified
stores with invented names, products with a name and a price, searches logged the way the Marché
logs them, and the outbox rows run through the worker functions. People and stores are invented."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.models.catalogue import MarketSearch, Product, ProductEvent
from app.models.images import Notification
from app.models.system import OutboxJob
from app.services import outbox
from app.services.store_market import jobs as market_jobs
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, Shop, buyer, code, open_store, relax_limits

__all__ = [
    "API",
    "Shop",
    "buyer",
    "clear_searches",
    "code",
    "drain",
    "log_search",
    "notices",
    "open_store",
    "product",
    "relax_limits",
    "rows_of",
    "set_price",
]

NO_OPTIONS = {"axes": (), "stock": {(): 5}}


async def clear_searches(session) -> None:
    """`market_searches` has no link to the tables a test run truncates: start from none."""
    await session.execute(delete(MarketSearch))
    await session.commit()


async def log_search(
    session, q: str, *, results: int = 1, times: int = 1, days_ago: float = 0, **fields
) -> None:
    """`times` searches typed `days_ago` days ago (the words as the Marché logs them)."""
    when = datetime.now(UTC) - timedelta(days=days_ago)
    for _ in range(times):
        session.add(MarketSearch(q=q, results=results, created_at=when, **fields))
    await session.commit()


async def product(session, shop: Shop, name: str, price: str = "80.000", **fields) -> Product:
    """A published fashion product of the shop with one colour and two sizes in stock."""
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name=name,
        price=price,
        stock=fields.pop("stock", {("beige", "m"): 5, ("beige", "l"): 5}),
        hashtags=fields.pop("hashtags", ["lin"]),
        **fields,
    )


async def set_price(session, item: Product, new: str, *, event: bool = True) -> None:
    """The store moves the real price; the history says so (`price_changed {old, new}`)."""
    old = item.price
    await session.execute(update(Product).where(Product.id == item.id).values(price=new))
    if event:
        session.add(
            ProductEvent(
                product_id=item.id,
                kind="price_changed",
                data={"old": f"{old:.3f}", "new": f"{float(new):.3f}"},
            )
        )
    await session.commit()
    await session.refresh(item)


async def notices(session, user_id, kind: str | None = None) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == user_id)
    if kind:
        stmt = stmt.where(Notification.kind == kind)
    return list(await session.scalars(stmt.order_by(Notification.created_at, Notification.id)))


async def rows_of(session, job_type: str) -> list[OutboxJob]:
    return list(
        await session.scalars(
            select(OutboxJob).where(OutboxJob.job_type == job_type).order_by(OutboxJob.created_at)
        )
    )


async def drain(engine, session, *functions) -> list[str]:
    """The outbox dispatcher, with the worker functions of the market tab (and the catalogue's
    restock alert) run at once, each in its own session. Returns the names of the ones it ran."""
    from app.services.catalogue import jobs as catalogue_jobs

    factory = async_sessionmaker(engine, expire_on_commit=False)
    known = {f.__name__: f for f in [*market_jobs.FUNCTIONS, *catalogue_jobs.FUNCTIONS]}
    ran: list[str] = []

    async def enqueue(function, _job_id=None, **kwargs):
        if function in known and (not functions or function in functions):
            ran.append(function)
            await known[function]({"session_factory": factory}, **kwargs)

    await outbox.dispatch(session, enqueue)
    await session.commit()
    return ran
