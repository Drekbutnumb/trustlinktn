"""The Vitrine of a store page: the pinned products ("À la une"), the newest, the most ordered, and
the latest posts.

The products are the Marché's cards, built once for all the lists together (a product that is both
pinned and new is one card), and the products the latest posts share are in that same batch: the
post cards take them as built (`cards_built`) instead of building them again. The posts are the
community's post cards for the reader. A block the store hid is still given (the page decides what
to show: `blocks` lists the shown ones, in order).
Nothing here is paid or "recommended": the pins are the store's choice, "new" is by date and "most
ordered" is a count of the orders the store took.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_card_schemas import MarketCardOut
from app.api.v1.store_page_schemas import ShowcaseOut
from app.models.community import Post
from app.services.catalogue.cards import cards_built, reader_governorate
from app.services.community.feed import visible_posts
from app.services.community.present import Presenter
from app.services.settings import get_setting
from app.services.store_page import blocks
from app.services.store_page.catalogue import StoreCatalogue
from app.services.store_page.common import PageStore


async def latest_posts(session: AsyncSession, profile_id: uuid.UUID, limit: int) -> list[Post]:
    """The store's newest visible posts (as a store)."""
    if limit <= 0:
        return []
    return list(
        await session.scalars(
            visible_posts()
            .where(Post.store_profile_id == profile_id)
            .order_by(Post.created_at.desc(), Post.id.desc())
            .limit(limit)
        )
    )


async def build_showcase(
    session: AsyncSession,
    store: PageStore,
    catalogue: StoreCatalogue,
    presenter: Presenter,
    governorate: str | None,
) -> ShowcaseOut:
    pinned = await catalogue.by_ids(store.id, list(store.details.pinned_product_ids or []))
    new = await catalogue.newest(store.id, int(await get_setting(session, "store_page_new_count")))
    most = await catalogue.most_ordered(
        store.id, int(await get_setting(session, "store_page_most_ordered_count"))
    )
    products = list({p.id: p for p in [*pinned, *new, *most]}.values())
    posts = await latest_posts(
        session, store.id, int(await get_setting(session, "store_page_posts_count"))
    )
    # A post's card shows the product in the reader's own governorate (the one she keeps): when
    # that is the page's, the shared products the lists do not hold join this batch.
    shared = {p.shared_product_id for p in posts if p.shared_product_id is not None}
    shared -= {p.id for p in products}
    if shared and governorate == await reader_governorate(session, catalogue.viewer):
        products += await catalogue.public_by_ids(shared)
    builder = catalogue.cards(governorate)
    built = await builder.cards(products)
    cards: dict[uuid.UUID, MarketCardOut] = {c.id: c for c in built}

    def of(rows) -> list[MarketCardOut]:
        return [cards[p.id] for p in rows if p.id in cards]

    with cards_built(builder, built):
        latest = await presenter.post_cards(posts)
    return ShowcaseOut(
        blocks=blocks.effective(list(store.details.showcase_blocks or [])),
        pinned=of(pinned),
        new=of(new),
        most_ordered=of(most),
        latest_posts=latest,
    )
