import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class Setting(Base):
    """Tunable thresholds. Code has defaults (services/settings.py); a row overrides them."""

    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[Any] = mapped_column(JSONB)
    description: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class OutboxJob(UUIDPk, CreatedAt, Base):
    """Background job saved in the same transaction as the data it's about.

    A dispatcher (later, arq) moves undispatched rows to Redis. No job is ever lost.
    """

    __tablename__ = "outbox"
    __table_args__ = (
        Index("ix_outbox_pending", "created_at", postgresql_where=text("dispatched_at IS NULL")),
    )

    job_type: Mapped[str] = mapped_column(String(64))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    last_error: Mapped[str | None] = mapped_column(Text)


class Lookup(UUIDPk, CreatedAt, Base):
    """Every lookup is logged: abuse detection, rate analysis, "checked N times" for buyers."""

    __tablename__ = "lookups"
    __table_args__ = (
        Index("ix_lookups_query", "query_hmac", "created_at"),
        Index("ix_lookups_user", "user_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    query_type: Mapped[str] = mapped_column(String(16))  # store | phone
    query_hmac: Mapped[bytes] = mapped_column(LargeBinary(32))
    result_cluster_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("clusters.id"))
    purpose: Mapped[str] = mapped_column(String(16))  # seller_check | buyer_check | self_check
    ip_hash: Mapped[bytes | None] = mapped_column(LargeBinary(32))
    # Set when buyer-side results are shown, to trace leaked screenshots (step 8).
    watermark_code: Mapped[str | None] = mapped_column(String(16))


class AuditLog(UUIDPk, CreatedAt, Base):
    """Append-only record of sensitive actions (raw evidence access, publishing...)."""

    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_log_target", "target_type", "target_id"),)

    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    action: Mapped[str] = mapped_column(String(64))
    target_type: Mapped[str] = mapped_column(String(32))
    target_id: Mapped[str] = mapped_column(String(64))
    detail: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class Snapshot(UUIDPk, CreatedAt, Base):
    """A saved copy of a public page (HTML + screenshot) at a point in time: proof of
    what a store showed when it was checked, even if it changes later."""

    __tablename__ = "snapshots"
    __table_args__ = (Index("ix_snapshots_target", "target_type", "target_id"),)

    target_type: Mapped[str] = mapped_column(String(32))  # profile
    target_id: Mapped[uuid.UUID] = mapped_column()
    source_url: Mapped[str] = mapped_column(Text)
    final_url: Mapped[str | None] = mapped_column(Text)
    # ok | blocked | not_found | error | other_account (recycled handle)
    result: Mapped[str] = mapped_column(String(16))
    http_status: Mapped[int | None] = mapped_column(SmallInteger)
    title: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    image_url: Mapped[str | None] = mapped_column(Text)
    content_hash: Mapped[str | None] = mapped_column(String(64))
    html_key: Mapped[str | None] = mapped_column(String(256))
    screenshot_key: Mapped[str | None] = mapped_column(String(256))
    # Product / profile photo URLs seen on the page (indexed by the worker).
    image_urls: Mapped[list[str] | None] = mapped_column(JSONB)
