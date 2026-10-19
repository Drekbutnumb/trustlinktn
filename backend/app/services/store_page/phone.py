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
    who = viewer.user.id if viewer.user is not None else None
    audit(session, who, ACTION, "store", store.id, None if who else {"viewer_key": key})
    await session.flush()
    return number
