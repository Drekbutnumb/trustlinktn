"""The Vitrine of a store page: the pinned products ("À la une"), the newest, the most ordered, and
the latest posts.

The products are the Marché's cards, built once for all the lists together (a product that is both
pinned and new is one card); the posts are the community's post cards for the reader. A block the
store hid is still given (the page decides what to show: `blocks` lists the shown ones, in order).
Nothing here is paid or "recommended": the pins are the store's choice, "new" is by date and "most
ordered" is a count of the orders the store took.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_card_schemas import MarketCardOut
from app.api.v1.store_page_schemas import ShowcaseOut
from app.models.community import Post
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
    cards: dict[uuid.UUID, MarketCardOut] = {
        c.id: c for c in await catalogue.cards(governorate).cards(products)
    }

    def of(rows) -> list[MarketCardOut]:
        return [cards[p.id] for p in rows if p.id in cards]

    posts = await latest_posts(
        session, store.id, int(await get_setting(session, "store_page_posts_count"))
    )
    return ShowcaseOut(
        blocks=blocks.effective(list(store.details.showcase_blocks or [])),
        pinned=of(pinned),
        new=of(new),
        most_ordered=of(most),
        latest_posts=await presenter.post_cards(posts),
    )
