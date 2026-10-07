"""A click on "Afficher le numéro" (section 9c, C7): the store's business number, on demand.

The store page shows its business number at once only when its owner switched "show the number
without a click" on; otherwise a reader clicks, and this gives it. Only a store's own SMS-confirmed
business number (`StoreBusinessPhone`, the same one the page and the lookup show): never an
account's phone, never a person's.

Every display is logged (an audit row: the account when signed in, else the keyed hash of the
device or address, never the raw key) and limited per reader and hour
(`business_phone_views_per_hour`), so the number cannot be harvested.
"""

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.errors import NotFoundError
from app.core.rate_limit import hit
from app.services.audit import audit
from app.services.business_phone import BusinessPhoneService
from app.services.settings import get_setting
from app.services.store_analysis.views import Viewer
from app.services.store_page.common import find_public_store, profile_ids_of

ACTION = "business_phone.shown"


class NoBusinessPhoneError(NotFoundError):
    code = "no_business_phone"


async def show_business_phone(
    session: AsyncSession, redis: Redis, viewer: Viewer, slug: str
) -> str:
    """The store's business number ("+216 22 123 456"). `404 store_not_found` (the store has no
    page), `404 no_business_phone` (it has no number to show), `429 rate_limited`. Logged; the
    caller commits."""
    key = viewer.key()
    limit = int(await get_setting(session, "business_phone_views_per_hour"))
    await hit(redis, f"business_phone:views:{key}", limit, 3600)
    store = await find_public_store(session, slug=slug)
    ids = await profile_ids_of(session, store.profile)
    number = await BusinessPhoneService(session, get_crypto()).public_number(
        [store.id, *[i for i in ids if i != store.id]]
    )
    if number is None:
        raise NoBusinessPhoneError("this store has no business number")
    # Who looked: the account, else the keyed hash of the device (or the address and browser).
    who = viewer.user.id if viewer.user is not None else None
    audit(session, who, ACTION, "store", store.id, None if who else {"viewer_key": key})
    await session.flush()
    return number
