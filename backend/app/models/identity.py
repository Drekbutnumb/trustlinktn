"""Identity core: identifiers are graph nodes, edges link them, clusters are components.

Types, platforms and edge reasons are lookup tables (not DB enums) so new ones are
a data change, not a schema change.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    LargeBinary,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Named, Timestamps, UUIDPk, Worded

# ---------- lookup tables ----------


class IdentifierType(Worded, Base):
    __tablename__ = "identifier_types"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    description: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Platform(Named, Base):
    __tablename__ = "platforms"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class EdgeReason(Worded, Base):
    __tablename__ = "edge_reasons"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    description: Mapped[str] = mapped_column(Text)
    # False = edge is only a suggestion (e.g. similar names) and never merges clusters.
    auto_cluster: Mapped[bool] = mapped_column(Boolean)
    default_weight: Mapped[float] = mapped_column(Float, server_default=text("1.0"))


# ---------- graph ----------


class Identifier(UUIDPk, CreatedAt, Base):
    __tablename__ = "identifiers"
    __table_args__ = (UniqueConstraint("type_code", "value_hmac"),)

    type_code: Mapped[str] = mapped_column(ForeignKey("identifier_types.code"))
    value_hmac: Mapped[bytes] = mapped_column(LargeBinary(32))
    hmac_key_version: Mapped[int] = mapped_column(SmallInteger)
    value_encrypted: Mapped[bytes] = mapped_column(LargeBinary)
    display_hint: Mapped[str] = mapped_column(String(128))
    first_source: Mapped[str] = mapped_column(String(32))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Cluster(UUIDPk, Timestamps, Base):
    __tablename__ = "clusters"
    __table_args__ = (CheckConstraint("status IN ('active', 'merged')", name="status"),)

    status: Mapped[str] = mapped_column(String(16), server_default="active")
    merged_into_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("clusters.id"))


class IdentifierLink(UUIDPk, CreatedAt, Base):
    """Identifier membership in a cluster. History kept: old links get removed_at."""

    __tablename__ = "identifier_links"
    __table_args__ = (
        Index(
            "uq_identifier_links_active",
            "identifier_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
        Index(
            "ix_identifier_links_cluster_active",
            "cluster_id",
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    identifier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"))
    cluster_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clusters.id"))
    source: Mapped[str] = mapped_column(String(32))
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class IdentifierEdge(UUIDPk, CreatedAt, Base):
    __tablename__ = "identifier_edges"
    __table_args__ = (
        # Store each pair once, in a fixed order.
        CheckConstraint("identifier_a_id < identifier_b_id", name="ordered_pair"),
        CheckConstraint("status IN ('active', 'suggested', 'removed')", name="status"),
        Index(
            "uq_identifier_edges_live",
            "identifier_a_id",
            "identifier_b_id",
            "reason_code",
            unique=True,
            postgresql_where=text("status <> 'removed'"),
        ),
        Index("ix_identifier_edges_b", "identifier_b_id"),
        # the moderators' suggestions queue, newest first
        Index(
            "ix_identifier_edges_suggested",
            "created_at",
            postgresql_where=text("status = 'suggested'"),
        ),
    )

    identifier_a_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"))
    identifier_b_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"))
    reason_code: Mapped[str] = mapped_column(ForeignKey("edge_reasons.code"))
    status: Mapped[str] = mapped_column(String(16))
    weight: Mapped[float] = mapped_column(Float)
    # What produced the edge (a claim, a listing, a moderator action...).
    source_type: Mapped[str | None] = mapped_column(String(32))
    source_id: Mapped[str | None] = mapped_column(String(64))
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    removed_reason: Mapped[str | None] = mapped_column(Text)
    # What the edge was when it was removed (migration 0053): active = a link a moderator took
    # away (maybe a split), suggested = a suggestion refused. Null on older removed edges.
    removed_from: Mapped[str | None] = mapped_column(String(16))
    # A suggestion a moderator promoted to a link (status active), with the written reason.
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    confirmed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    confirm_reason: Mapped[str | None] = mapped_column(Text)


class ClusterAction(UUIDPk, CreatedAt, Base):
    """Append-only log of every merge / split, and of every staff decision on a link (link,
    unlink, confirm, reject: services/identity/staff.py), even when no cluster changed."""

    __tablename__ = "cluster_actions"
    __table_args__ = (
        CheckConstraint(
            "action IN ('merge', 'split', 'link', 'unlink', 'confirm', 'reject')", name="action"
        ),
        Index("ix_cluster_actions_cluster", "cluster_id", "created_at"),
    )

    action: Mapped[str] = mapped_column(String(16))
    cluster_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clusters.id"))
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str] = mapped_column(Text)
    before: Mapped[dict[str, Any]] = mapped_column(JSONB)
    after: Mapped[dict[str, Any]] = mapped_column(JSONB)


class IdentifierPeriod(UUIDPk, CreatedAt, Base):
    """Ownership periods: a recycled number or sold store starts a new period."""

    __tablename__ = "identifier_periods"

    identifier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"), index=True)
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reason: Mapped[str] = mapped_column(String(32))


# ---------- profiles ----------


class Profile(UUIDPk, Timestamps, Base):
    __tablename__ = "profiles"
    __table_args__ = (
        Index(
            "uq_profiles_platform_internal_id",
            "platform_code",
            "platform_internal_id",
            unique=True,
            postgresql_where=text("platform_internal_id IS NOT NULL"),
        ),
    )

    platform_code: Mapped[str] = mapped_column(ForeignKey("platforms.code"))
    platform_internal_id: Mapped[str | None] = mapped_column(String(64))
    current_handle: Mapped[str | None] = mapped_column(String(128))
    url: Mapped[str] = mapped_column(Text)
    identifier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"), unique=True)
    needs_resolution: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProfileHandleHistory(UUIDPk, Base):
    __tablename__ = "profile_handle_history"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    handle: Mapped[str] = mapped_column(String(128))
    seen_from: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    seen_to: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
