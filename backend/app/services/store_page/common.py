import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import Labels
from app.api.v1.store_page_schemas import CodeNameOut, PageAccountOut, PictureOut
from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.core.tz import TIMEZONE
from app.models.community import Media
from app.models.identity import IdentifierLink, Profile
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.catalogue.visibility import owns_store
from app.services.image_match import cluster_profile_ids
from app.services.my_store import NATIVE_PLATFORM
from app.services.settings import get_setting

PUBLIC_STATUSES = ("open", "paused", "closed")


class StoreNotFoundError(NotFoundError):
    code = "store_not_found"


def labels(row: Any, prefix: str = "name") -> Labels:
    return Labels(
        fr=getattr(row, f"{prefix}_fr"),
        ar=getattr(row, f"{prefix}_ar"),
        en=getattr(row, f"{prefix}_en"),
    )


def code_name(row: Any) -> CodeNameOut:
    return CodeNameOut(code=row.code, name=labels(row))


@dataclass
class PageStore:
    profile: Profile
    details: StoreDetails
    kind: str
    owner_user_id: uuid.UUID
    preview: bool = False

    @property
    def id(self) -> uuid.UUID:
        return self.profile.id

    @property
    def name(self) -> str:
        return self.details.name or self.profile.current_handle or self.profile.url

    @property
    def status(self) -> str:
        return self.details.status


def live_period():
    return (OwnershipPeriod.ended_at.is_(None), OwnershipPeriod.valid_until > func.now())


async def current_period(session: AsyncSession, profile_id: uuid.UUID) -> OwnershipPeriod | None:
    return await session.scalar(
        select(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == profile_id, *live_period())
        .order_by(OwnershipPeriod.started_at.desc())
        .limit(1)
    )


async def find_public_store(
    session: AsyncSession, *, slug: str | None = None, profile_id: uuid.UUID | None = None
) -> PageStore:
    stmt = (
        select(StoreDetails, Profile)
        .join(Profile, Profile.id == StoreDetails.profile_id)
        .where(StoreDetails.status.in_(PUBLIC_STATUSES))
    )
    if slug is not None:
        stmt = stmt.where(StoreDetails.slug == slug.strip().lower())
    elif profile_id is not None:
        stmt = stmt.where(StoreDetails.profile_id == profile_id)
    else:
        raise StoreNotFoundError("store not found")
    row = (await session.execute(stmt)).first()
    if row is None and profile_id is not None:
        row = await _store_of_linked_page(session, profile_id)
    if row is None:
        raise StoreNotFoundError("store not found")
    details, profile = row
    period = await current_period(session, profile.id)
    if period is None:
        raise StoreNotFoundError("store not found")
    return PageStore(profile, details, period.verification_kind, period.user_id)


async def _store_of_linked_page(
    session: AsyncSession, profile_id: uuid.UUID
) -> tuple[StoreDetails, Profile] | None:
    period = await current_period(session, profile_id)
    if period is None:
        return None
    rows = await session.execute(
        select(StoreDetails, Profile)
        .join(Profile, Profile.id == StoreDetails.profile_id)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .where(
            StoreDetails.owner_user_id == period.user_id,
            StoreDetails.status.in_(PUBLIC_STATUSES),
            OwnershipPeriod.user_id == period.user_id,
            *live_period(),
        )
        .order_by(StoreDetails.created_at)
        .limit(1)
    )
    return rows.first()


async def find_page_store(session: AsyncSession, viewer: User | None, *, slug: str) -> PageStore:
    try:
        return await find_public_store(session, slug=slug)
    except StoreNotFoundError:
        if viewer is None:
            raise
    details = await session.scalar(
        select(StoreDetails).where(
            StoreDetails.slug == slug.strip().lower(), StoreDetails.status == "in_preparation"
        )
    )
    if details is None or not await owns_store(session, viewer, details.profile_id):
        raise StoreNotFoundError("store not found")
    store = await store_of_owner(session, details.profile_id, details)
    store.preview = True
    return store


async def store_of_owner(
    session: AsyncSession, profile_id: uuid.UUID, details: StoreDetails
) -> PageStore:
    profile = await session.get_one(Profile, profile_id)
    period = await current_period(session, profile_id)
    if period is None:
        raise StoreNotFoundError("store not found")
    return PageStore(profile, details, period.verification_kind, period.user_id)


async def cluster_and_profile_ids(
    session: AsyncSession, profile: Profile
) -> tuple[uuid.UUID | None, list[uuid.UUID]]:
    cluster_id = await cluster_of(session, profile)
    if cluster_id is None:
        return None, [profile.id]
    ids = list(dict.fromkeys([profile.id, *await cluster_profile_ids(session, cluster_id)]))
    return cluster_id, ids


async def profile_ids_of(session: AsyncSession, profile: Profile) -> list[uuid.UUID]:
    return (await cluster_and_profile_ids(session, profile))[1]


async def cluster_of(session: AsyncSession, profile: Profile) -> uuid.UUID | None:
    return await session.scalar(
        select(IdentifierLink.cluster_id).where(
            IdentifierLink.identifier_id == profile.identifier_id,
            IdentifierLink.removed_at.is_(None),
        )
    )


async def first_verified_at(session: AsyncSession, profile_ids: list[uuid.UUID]) -> datetime | None:
    return await session.scalar(
        select(func.min(OwnershipPeriod.started_at)).where(
            OwnershipPeriod.profile_id.in_(profile_ids)
        )
    )


async def accounts_of(session: AsyncSession, store: PageStore) -> list[PageAccountOut]:
    rows = await session.execute(
        select(Profile.platform_code, Profile.current_handle, Profile.url)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .where(
            OwnershipPeriod.user_id == store.owner_user_id,
            *live_period(),
            Profile.platform_code != NATIVE_PLATFORM,
        )
        .order_by(OwnershipPeriod.started_at, Profile.id)
    )
    return [PageAccountOut(platform=p, handle=h, url=u) for p, h, u in rows]


class Pictures:
    def __init__(self, session: AsyncSession, *, s3_public=None, bucket: str | None = None):
        self.s = session
        self.bucket = bucket or get_settings().s3_bucket_evidence
        if s3_public is None:
            from app.services.community.present import _default_s3_public

            s3_public = _default_s3_public()
        self.s3_public = s3_public

    def _url(self, key: str | None, ttl: int) -> str | None:
        if not key:
            return None
        return self.s3_public.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=ttl
        )

    async def many(self, media_ids: list[uuid.UUID | None]) -> dict[uuid.UUID, PictureOut]:
        ids = {m for m in media_ids if m is not None}
        if not ids:
            return {}
        ttl = int(await get_setting(self.s, "community_media_url_ttl_seconds"))
        rows = await self.s.scalars(select(Media).where(Media.id.in_(ids), Media.status == "ready"))
        return {
            m.id: PictureOut(
                id=m.id,
                url=self._url(m.storage_key, ttl) or "",
                thumb_url=self._url(m.thumb_key, ttl),
            )
            for m in rows
        }


def now() -> datetime:
    return datetime.now(UTC)


def tunis_month(column):
    return func.to_char(
        func.timezone(literal_column(f"'{TIMEZONE}'"), column), literal_column("'YYYY-MM'")
    )
