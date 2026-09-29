"""Communities (Reddit-style): posts, nested comments, media, reactions, follows, reports.

Talk happens here; accusations belong in claims (filters send them there). Reactions
only sort content: they never touch trust tiers, store facts or ratings.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk

CONTENT_STATUS = "status IN ('visible', 'hidden', 'removed')"
TARGET_TYPE = "target_type IN ('post', 'comment')"


class PostKind(Base):
    """discussion, question, store_post... (lookup table)."""

    __tablename__ = "post_kinds"

    code: Mapped[str] = mapped_column(String(24), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    store_only: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ReactionKind(Base):
    """upvote, helpful, save, share (lookup table). weight = its part of the
    interaction score (admins tune it)."""

    __tablename__ = "reaction_kinds"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    weight: Mapped[float] = mapped_column(Float, server_default=text("1.0"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ContentReportReason(Base):
    __tablename__ = "content_report_reasons"

    code: Mapped[str] = mapped_column(String(24), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Community(UUIDPk, Timestamps, Base):
    __tablename__ = "communities"

    slug: Mapped[str] = mapped_column(String(48), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(Text, server_default="")
    category: Mapped[str | None] = mapped_column(String(32))
    icon: Mapped[str | None] = mapped_column(String(32))  # icon name for the UI
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    member_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    post_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CommunityFollow(UUIDPk, CreatedAt, Base):
    __tablename__ = "community_follows"
    __table_args__ = (UniqueConstraint("user_id", "community_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    community_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("communities.id"), index=True)


class StoreFollow(UUIDPk, CreatedAt, Base):
    """Follow a verified store (its posts show in your feed)."""

    __tablename__ = "store_follows"
    __table_args__ = (UniqueConstraint("user_id", "profile_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)


class Post(UUIDPk, Timestamps, Base):
    __tablename__ = "posts"
    __table_args__ = (
        CheckConstraint(CONTENT_STATUS, name="status"),
        CheckConstraint("price IS NULL OR price >= 0", name="price"),
        Index("ix_posts_community_created", "community_id", "created_at"),
        Index("ix_posts_hot", "hot_score"),
        Index("ix_posts_store", "store_profile_id", "created_at"),
    )

    community_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("communities.id"))
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    # Posted as a verified store (store posts): shows the store, not the person.
    store_profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    kind: Mapped[str] = mapped_column(ForeignKey("post_kinds.code"))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, server_default="")
    price: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    currency: Mapped[str] = mapped_column(String(3), server_default="TND")
    language: Mapped[str | None] = mapped_column(String(8))
    # Store mentions rendered as fact cards: [{"profile_id": "...", "platform": ..., "handle": ...}]
    mentions: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(16), server_default="visible")
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    removal_reason: Mapped[str | None] = mapped_column(Text)
    # Question posts: the answer the author marked as the best one.
    accepted_comment_id: Mapped[uuid.UUID | None] = mapped_column()
    # Counters (kept up to date by the service; counted = anti-abuse weighted).
    comment_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    upvote_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    helpful_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    save_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    share_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    view_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    score: Mapped[float] = mapped_column(Float, server_default=text("0"))  # interactions
    hot_score: Mapped[float] = mapped_column(Float, server_default=text("0"))  # + time decay
    last_activity_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    # AI facts/flags, e.g. {"price": {"below_similar_pct": 60}, "flags": ["accusation"]}
    ai_facts: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class Comment(UUIDPk, Timestamps, Base):
    __tablename__ = "comments"
    __table_args__ = (
        CheckConstraint(CONTENT_STATUS, name="status"),
        CheckConstraint("depth BETWEEN 0 AND 8", name="depth"),
        Index("ix_comments_post_created", "post_id", "created_at"),
    )

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id"))
    parent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("comments.id"), index=True)
    depth: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    store_profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), server_default="visible")
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    removal_reason: Mapped[str | None] = mapped_column(Text)
    reply_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    upvote_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    helpful_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    score: Mapped[float] = mapped_column(Float, server_default=text("0"))
    ai_facts: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class Media(UUIDPk, CreatedAt, Base):
    """Pictures in posts and comments (presigned upload, like evidence)."""

    __tablename__ = "media"
    __table_args__ = (
        CheckConstraint("status IN ('pending_upload', 'ready', 'rejected')", name="status"),
        Index("ix_media_post", "post_id"),
        Index("ix_media_comment", "comment_id"),
    )

    uploader_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    post_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id"))
    comment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("comments.id"))
    position: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    storage_key: Mapped[str] = mapped_column(String(256))
    thumb_key: Mapped[str | None] = mapped_column(String(256))
    mime: Mapped[str] = mapped_column(String(64))
    size_bytes: Mapped[int] = mapped_column(Integer)
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    sha256: Mapped[bytes | None] = mapped_column(LargeBinary(32))
    phash: Mapped[int | None] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(16), server_default="pending_upload")
    # Store posts: the photo's entry in the image index (stolen-photo check).
    image_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("images.id"))
    # e.g. {"registered_original_of": {...}} when it's another store's original
    facts: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class Reaction(UUIDPk, CreatedAt, Base):
    """One per user, target and kind. counted=false: kept but worth 0 in the ranking
    (own content, new account, same device as an earlier reaction)."""

    __tablename__ = "reactions"
    __table_args__ = (
        CheckConstraint(TARGET_TYPE, name="target_type"),
        UniqueConstraint("user_id", "target_type", "target_id", "kind"),
        Index("ix_reactions_target", "target_type", "target_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    target_type: Mapped[str] = mapped_column(String(8))
    target_id: Mapped[uuid.UUID] = mapped_column()
    kind: Mapped[str] = mapped_column(ForeignKey("reaction_kinds.code"))
    counted: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    device_key_hash: Mapped[bytes | None] = mapped_column(LargeBinary(32))


class PostView(Base):
    """A post read by a user (once per user): the 'view' interaction."""

    __tablename__ = "post_views"

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )


class ContentReport(UUIDPk, CreatedAt, Base):
    __tablename__ = "content_reports"
    __table_args__ = (
        CheckConstraint(TARGET_TYPE, name="target_type"),
        CheckConstraint("status IN ('open', 'actioned', 'dismissed')", name="status"),
        UniqueConstraint("reporter_user_id", "target_type", "target_id"),
        Index("ix_content_reports_open", "created_at", postgresql_where=text("status = 'open'")),
    )

    reporter_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    target_type: Mapped[str] = mapped_column(String(8))
    target_id: Mapped[uuid.UUID] = mapped_column(index=True)
    reason_code: Mapped[str] = mapped_column(ForeignKey("content_report_reasons.code"))
    note: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(8), server_default="user")  # user | ai
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_note: Mapped[str | None] = mapped_column(Text)
