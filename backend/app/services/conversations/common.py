import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order
from app.models.community import Media
from app.models.messaging import Conversation
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.settings import get_setting

BUYER, STORE = "buyer", "store"
QUESTION, ORDER = "question", "order"


def side_of(conv: Conversation, user_id: uuid.UUID) -> str | None:
    if conv.buyer_user_id == user_id:
        return BUYER
    if conv.store_user_id == user_id:
        return STORE
    return None


def other_side(side: str) -> str:
    return STORE if side == BUYER else BUYER


def finished_at(order: Order) -> datetime | None:
    return order.closed_at or order.buyer_received_at


async def closing_time(session: AsyncSession, order: Order) -> datetime | None:
    done = finished_at(order)
    if done is None:
        return None
    return done + timedelta(days=int(await get_setting(session, "conversation_close_days")))


def effective_closes_at(conv: Conversation, order: Order | None, days: int) -> datetime | None:
    if conv.closes_at is not None:
        return conv.closes_at
    done = finished_at(order) if order is not None else None
    return done + timedelta(days=days) if done is not None else None


def is_closed(conv: Conversation, closes_at: datetime | None, now: datetime | None = None) -> bool:
    if conv.closed_at is not None:
        return True
    return closes_at is not None and closes_at <= (now or datetime.now(UTC))


async def store_owner_user_id(
    session: AsyncSession, profile_id: uuid.UUID, fallback: uuid.UUID
) -> uuid.UUID:
    owner = await session.scalar(
        select(OwnershipPeriod.user_id)
        .where(
            OwnershipPeriod.profile_id == profile_id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > func.now(),
        )
        .order_by(OwnershipPeriod.started_at.desc())
        .limit(1)
    )
    return owner or fallback


async def user_id_of_phone(session: AsyncSession, identifier_id: uuid.UUID) -> uuid.UUID | None:
    return await session.scalar(select(User.id).where(User.phone_identifier_id == identifier_id))


class PhotoLinks:
    def __init__(self, session: AsyncSession, s3_public, bucket: str | None):
        self.s = session
        self.s3_public = s3_public
        self.bucket = bucket
        self._ttl: int | None = None

    async def ttl(self) -> int:
        if self._ttl is None:
            self._ttl = int(await get_setting(self.s, "community_media_url_ttl_seconds"))
        return self._ttl

    def url(self, key: str | None, ttl: int) -> str | None:
        if not key or self.s3_public is None:
            return None
        return self.s3_public.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=ttl
        )

    def pair(self, media: Media, ttl: int) -> tuple[str, str | None] | None:
        url = self.url(media.storage_key, ttl)
        return None if url is None else (url, self.url(media.thumb_key, ttl))
