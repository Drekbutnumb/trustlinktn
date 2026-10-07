"""One index for every image we see: evidence, store photos, registered originals.

Two fingerprints per image:
- phash (64-bit): the same photo resized / recompressed (small bit distance)
- embedding (CLIP, 512-d): visually the same even when cropped, filtered, watermarked
"""

import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk

EMBEDDING_DIM = 512


class Image(UUIDPk, CreatedAt, Base):
    __tablename__ = "images"
    __table_args__ = (
        CheckConstraint("source IN ('evidence', 'store_photo', 'original')", name="source"),
        CheckConstraint("status IN ('pending', 'indexed', 'failed')", name="status"),
        Index(
            "uq_images_evidence",
            "evidence_id",
            unique=True,
            postgresql_where=text("evidence_id IS NOT NULL"),
        ),
        Index(
            "uq_images_profile_sha",
            "profile_id",
            "sha256",
            unique=True,
            postgresql_where=text("source = 'store_photo'"),
        ),
        Index("ix_images_phash", "phash"),
        # the copied-photo match reads only the rows of one source (bit_count cannot use an index)
        Index("ix_images_source", "source"),
        Index(
            "ix_images_embedding",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    source: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    evidence_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("evidence.id"))
    # Store the photo was seen on (store photos) or registered for (originals).
    profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"), index=True)
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    snapshot_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("snapshots.id"))
    source_url: Mapped[str | None] = mapped_column(Text)  # public URL (store photos)
    storage_key: Mapped[str | None] = mapped_column(String(256))  # our copy / thumbnail
    sha256: Mapped[bytes | None] = mapped_column(LargeBinary(32))
    phash: Mapped[int | None] = mapped_column(BigInteger)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIM))
    embedding_model: Mapped[str | None] = mapped_column(String(64))
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    indexed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Notification(UUIDPk, CreatedAt, Base):
    """In-app notifications (e.g. "your registered photo appears on another store")."""

    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_user_unread", "user_id", postgresql_where=text("read_at IS NULL")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
