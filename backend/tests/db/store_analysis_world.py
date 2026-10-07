"""A store's Analyse and Audience to test against (section 9b, DSH-4 and DSH-5): an open verified
store, its products, product views written directly as the recorder leaves them (a keyed hash per
person, a place, a governorate, an hour), and the orders of tests/db/store_page_world.py and
tests/db/store_board_world.py. No lookup row is changed. People and stores are invented."""

import itertools
import uuid
from datetime import UTC, datetime, timedelta

from app.models.catalogue import ProductView
from tests.db.market_world import API, buyer, code, open_store, relax_limits
from tests.db.store_board_world import carrier_order
from tests.db.store_page_world import community, finished_order, make_post, react

__all__ = [
    "ANALYSIS",
    "API",
    "AUDIENCE",
    "VIEWS",
    "buyer",
    "carrier_order",
    "code",
    "community",
    "finished_order",
    "get_json",
    "make_post",
    "open_store",
    "people_keys",
    "react",
    "relax_limits",
    "views",
]

ANALYSIS = f"{API}/me/store/analysis"
AUDIENCE = f"{API}/me/store/audience"
VIEWS = f"{API}/market/views"
_KEYS = itertools.count(1)


def people_keys(n: int) -> list[str]:
    """`n` different people, as the keyed hash the recorder keeps (64 hex characters)."""
    return [f"{next(_KEYS):064x}" for _ in range(n)]


async def views(
    session,
    product,
    keys: list[str],
    *,
    place: str = "market_feed",
    governorate: str | None = None,
    opened: int = 0,
    ago: timedelta = timedelta(days=1),
    at: datetime | None = None,
    store_profile_id: uuid.UUID | None = None,
) -> None:
    """One view of the product per key (the first `opened` of them opened its window), `ago` before
    now (or at `at`)."""
    when = at or (datetime.now(UTC) - ago)
    for i, key in enumerate(keys):
        session.add(
            ProductView(
                product_id=product.id,
                store_profile_id=store_profile_id or product.profile_id,
                viewer_key=key,
                place=place,
                governorate_code=governorate,
                opened=i < opened,
                created_at=when,
            )
        )
    await session.commit()


async def get_json(api, url: str, headers: dict[str, str], **params) -> dict:
    r = await api.get(url, headers=headers, params=params or None)
    assert r.status_code == 200, r.text
    return r.json()
