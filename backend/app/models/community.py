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
from app.models.base import CreatedAt, Named, Timestamps, UUIDPk

CONTENT_STATUS = "status IN ('visible', 'hidden', 'removed')"
# 'product' and 'pcomment' (a product's comment): the Marché reuses reactions and reports.
TARGET_TYPE = "target_type IN ('post', 'comment', 'product', 'pcomment')"


class PostKind(Named, Base):
    """discussion, question, store_post... (lookup table)."""

    __tablename__ = "post_kinds"

    code: Mapped[str] = mapped_column(String(24), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    store_only: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ReactionKind(Named, Base):
    """upvote, helpful, save, share (lookup table). weight = its part of the
    interaction score (admins tune it)."""

    __tablename__ = "reaction_kinds"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    weight: Mapped[float] = mapped_column(Float, server_default=text("1.0"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ContentReportReason(Named, Base):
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
    # A category community (Fashion, Beauté…) is tied to a product category: stores may share
    # their products only there (COM-4). Null = a help community (Avant d'acheter, Livraison…).
    product_category_code: Mapped[str | None] = mapped_column(ForeignKey("categories.code"))


class CommunityFollow(UUIDPk, CreatedAt, Base):
    __tablename__ = "community_follows"
    __table_args__ = (UniqueConstraint("user_id", "community_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    community_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("communities.id"), index=True)
    # When the member last opened this community (COM-5: "new since your last visit").
    last_visit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CommunityProposal(UUIDPk, Timestamps, Base):
    """A member proposes a community; an admin accepts (the community is created) or refuses,
    always with a written reason (COM-1). Names are checked like posts (no phone numbers, no
    label words)."""

    __tablename__ = "community_proposals"
    __table_args__ = (
        CheckConstraint("status IN ('pending', 'accepted', 'refused')", name="status"),
    )

    proposer_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(Text, server_default="")
    reason: Mapped[str] = mapped_column(Text, server_default="")  # why it is missing
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_reason: Mapped[str | None] = mapped_column(Text)
    community_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("communities.id"))


class CommunityAnimateur(UUIDPk, CreatedAt, Base):
    """A member an admin named to animate one community (COM-2): pins a post or a reply, hides
    one until a moderator decides. Removing sets `removed_at` (history kept)."""

    __tablename__ = "community_animateurs"
    __table_args__ = (
        Index(
            "uq_community_animateurs_live",
            "community_id",
            "user_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    community_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("communities.id"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    named_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class PostFollow(UUIDPk, CreatedAt, Base):
    """A reader follows a post (COM-6): told about new replies; unfollow sets removed_at."""

    __tablename__ = "post_follows"
    __table_args__ = (
        Index(
            "uq_post_follows_live",
            "user_id",
            "post_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id"), index=True)
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StoreFollow(UUIDPk, CreatedAt, Base):
    """Follow a verified store (its posts show in your feed)."""

    __tablename__ = "store_follows"
    __table_args__ = (UniqueConstraint("user_id", "profile_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    # "Me prévenir des nouveaux produits" (SPG-3).
    notify_products: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class Post(UUIDPk, Timestamps, Base):
    __tablename__ = "posts"
    __table_args__ = (
        CheckConstraint(CONTENT_STATUS, name="status"),
        CheckConstraint("price IS NULL OR price >= 0", name="price"),
        Index("ix_posts_community_created", "community_id", "created_at"),
        # A public dispute is shared once per community (COM-3).
        Index(
            "uq_posts_shared_once",
            "community_id",
            "shared_claim_id",
            unique=True,
            postgresql_where=text("shared_claim_id IS NOT NULL AND removed_at IS NULL"),
        ),
        Index("ix_posts_hot", "hot_score"),
        CheckConstraint(
            "product_card IS NULL OR product_card IN ('big', 'mini')", name="product_card"
        ),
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
    # A post of kind "shared_dispute" (COM-3): the public dispute it carries (once per community).
    shared_claim_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("claims.id"), index=True)
    # A post of kind "shared_product" (COM-4): the product it shows, as a big or a mini card.
    shared_product_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("products.id"), index=True
    )
    product_card: Mapped[str | None] = mapped_column(String(8))
    # Pinned by the community's animateur (COM-2); null = not pinned.
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pinned_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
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
    # Mentions in a reply (COM-6): stores and members, rendered as cards; never a reported person.
    mentions: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB)
    # A reply pinned under its post by the community's animateur (COM-2).
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pinned_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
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
        Index("ix_media_product", "product_id"),
        Index("ix_media_product_comment", "product_comment_id"),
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
    # A product's photo (CAT-3), or a picture on a product's comment (CAT-8).
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id"))
    product_comment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("product_comments.id"))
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
    # user | ai | animateur (an animateur hid it until a moderator decides, COM-2)
    source: Mapped[str] = mapped_column(String(16), server_default="user")
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_note: Mapped[str | None] = mapped_column(Text)
