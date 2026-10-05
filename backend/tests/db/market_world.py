"""A Marché to test against: open verified stores with their details and delivery, buyers, photos.

Used by the Marché tests (listing, search, product page and thread, alerts, products shared in a
community). Products come from `tests/db/catalogue_factory.make_product` (rows written directly).
"""

import itertools
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import update

from app.models.community import Media
from app.models.identity import Profile
from app.models.stores import StoreDelivery, StoreDetails
from app.models.system import Setting
from app.models.users import User

API = "/api/v1"
_PHONES = itertools.count(5100000)


def next_phone() -> str:
    return f"2{next(_PHONES):07d}"


@dataclass
class Shop:
    headers: dict[str, str]
    user_id: uuid.UUID
    profile: Profile
    details: StoreDetails


async def relax_limits(session) -> None:
    """Posting limits of the safety module out of the way (tested there)."""
    for key, value in {
        "community_posts_per_hour": 1000,
        "community_posts_per_day": 1000,
        "community_comments_per_hour": 1000,
        "community_comments_per_day": 1000,
        "community_reactions_per_hour": 1000,
        "community_reactions_per_day": 1000,
        "community_new_account_limit_factor": 1.0,
    }.items():
        session.add(Setting(key=key, value=value))
    await session.commit()


async def open_store(
    session,
    signup,
    verified_stores,
    *,
    name: str = "Chic Store",
    slug: str | None = None,
    hashtags: list[str] | None = None,
    status: str = "open",
    delivery: bool = True,
    store_type: str | None = "resell",
) -> Shop:
    """A verified store account, its details (open) and a flat delivery (7 DT, 2 days)."""
    headers, user_id = await signup(next_phone())
    profile = await verified_stores.add(uuid.UUID(user_id))
    details = StoreDetails(
        profile_id=profile.id,
        owner_user_id=uuid.UUID(user_id),
        name=name,
        slug=slug or name.lower().replace(" ", "-"),
        hashtags=hashtags or [],
        store_type_code=store_type,
        status=status,
        opened_at=datetime.now(UTC) - timedelta(days=30),
    )
    session.add(details)
    if delivery:
        session.add(
            StoreDelivery(
                profile_id=profile.id,
                ships_from_code="tunis",
                mode_codes=["carrier"],
                fee_plan_code="flat",
                flat_fee=Decimal("7.000"),
                default_delay_days=2,
            )
        )
    await session.commit()
    return Shop(headers, uuid.UUID(user_id), profile, details)


async def buyer(session, signup, *, age_days: int = 30) -> tuple[dict[str, str], uuid.UUID]:
    """A buyer account, old enough for its reactions to count."""
    headers, user_id = await signup(next_phone())
    await session.execute(
        update(User)
        .where(User.id == uuid.UUID(user_id))
        .values(created_at=datetime.now(UTC) - timedelta(days=age_days))
    )
    await session.commit()
    return headers, uuid.UUID(user_id)


async def add_photo(session, product, owner_id: uuid.UUID, position: int = 0, **fields) -> Media:
    """A ready photo on the product (as the store's catalogue attaches it)."""
    media = Media(
        uploader_user_id=owner_id,
        product_id=product.id,
        position=position,
        storage_key=f"media/{uuid.uuid4()}.jpg",
        thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
        mime="image/jpeg",
        size_bytes=1000,
        width=800,
        height=1000,
        status="ready",
        **fields,
    )
    session.add(media)
    await session.commit()
    return media


def names(page: dict) -> list[str]:
    return [c["name"] for c in page["items"]]


def code(r) -> str:
    return r.json()["error"]["code"]
