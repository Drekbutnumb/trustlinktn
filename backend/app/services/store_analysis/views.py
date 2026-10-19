import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.errors import ValidationFailedError
from app.core.rate_limit import hit
from app.models.catalogue import Product, ProductView
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.catalogue.cards import reader_governorate
from app.services.catalogue.visibility import public_clause
from app.services.settings import get_setting


class InvalidPlaceError(ValidationFailedError):
    code = "invalid_place"


class TooManyProductsError(ValidationFailedError):
    code = "too_many_products"


class NothingToRecordError(ValidationFailedError):
    code = "nothing_to_record"


@dataclass(frozen=True)
class Viewer:
    user: User | None
    device_key: str | None
    ip: str
    user_agent: str

    def key(self) -> str:
        crypto = get_crypto()
        if self.user is not None:
            return crypto.hmac("view_user", str(self.user.id)).hex()
        if self.device_key and self.device_key.strip():
            return crypto.hmac("view_device", self.device_key.strip()[:128]).hex()
        return crypto.hmac("view_ip", f"{self.ip}|{self.user_agent[:200]}").hex()


class ViewRecorder:
    def __init__(self, session: AsyncSession, redis: Redis | None = None):
        self.s = session
        self.redis = redis

    async def record(
        self,
        viewer: Viewer,
        *,
        place: str,
        product_ids: list[uuid.UUID],
        opened_id: uuid.UUID | None = None,
        governorate: str | None = None,
    ) -> int:
        places = [str(p) for p in await get_setting(self.s, "product_view_places")]
        if place not in places:
            exc = InvalidPlaceError(f"unknown place: {place}")
            exc.extra = {"places": places}
            raise exc
        if len(product_ids) > int(await get_setting(self.s, "views_batch_max")):
            raise TooManyProductsError("too many products in one call")
        wanted = list(dict.fromkeys([*product_ids, *([opened_id] if opened_id else [])]))
        if not wanted:
            raise NothingToRecordError("send product_ids or opened_id")
        key = viewer.key()
        if self.redis is not None:
            per_minute = int(await get_setting(self.s, "views_per_minute"))
            await hit(self.redis, f"market:views:{key}", per_minute, 60)
        gov = await reader_governorate(self.s, viewer.user, governorate)

        products = (
            await self.s.execute(
                select(Product.id, Product.profile_id).where(
                    Product.id.in_(wanted), public_clause()
                )
            )
        ).all()
        own = await self._own_profiles(viewer.user)
        shown = {pid: profile for pid, profile in products if profile not in own}
        if not shown:
            return 0

        window = datetime.now(UTC) - timedelta(
            minutes=int(await get_setting(self.s, "views_dedupe_minutes"))
        )
        recent: dict[uuid.UUID, ProductView] = {}
        for row in await self.s.scalars(
            select(ProductView)
            .where(
                ProductView.viewer_key == key,
                ProductView.place == place,
                ProductView.product_id.in_(list(shown)),
                ProductView.created_at >= window,
            )
            .order_by(ProductView.created_at)
        ):
            recent[row.product_id] = row
        counted = 0
        for pid in wanted:
            if pid not in shown:
                continue
            opened = pid == opened_id
            existing = recent.get(pid)
            if existing is not None:
                if opened and not existing.opened:
                    existing.opened = True
                continue
            self.s.add(
                ProductView(
                    product_id=pid,
                    store_profile_id=shown[pid],
                    viewer_key=key,
                    place=place,
                    governorate_code=gov,
                    opened=opened,
                )
            )
            counted += 1
        await self.s.flush()
        return counted

    async def _own_profiles(self, user: User | None) -> set[uuid.UUID]:
        if user is None:
            return set()
        return set(
            await self.s.scalars(
                select(OwnershipPeriod.profile_id).where(
                    OwnershipPeriod.user_id == user.id,
                    OwnershipPeriod.ended_at.is_(None),
                    OwnershipPeriod.valid_until > func.now(),
                )
            )
        )
