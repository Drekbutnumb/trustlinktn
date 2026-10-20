import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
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
from app.models.base import CreatedAt, Timestamps, UUIDPk


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[Any] = mapped_column(JSONB)
    description: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class OutboxJob(UUIDPk, CreatedAt, Base):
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
    __tablename__ = "lookups"
    __table_args__ = (
        Index("ix_lookups_query", "query_hmac", "created_at"),
        Index("ix_lookups_user", "user_id", "created_at"),
        Index(
            "ix_lookups_watermark",
            "watermark_code",
            postgresql_where=text("watermark_code IS NOT NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    query_type: Mapped[str] = mapped_column(String(16))
    query_hmac: Mapped[bytes] = mapped_column(LargeBinary(32))
    result_cluster_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("clusters.id"))
    purpose: Mapped[str] = mapped_column(String(16))
    ip_hash: Mapped[bytes | None] = mapped_column(LargeBinary(32))
    watermark_code: Mapped[str | None] = mapped_column(String(16))


class BuyerCheckFlag(UUIDPk, Timestamps, Base):
    __tablename__ = "buyer_check_flags"
    __table_args__ = (
        CheckConstraint("status IN ('open', 'cleared', 'revoked')", name="status"),
        Index(
            "uq_buyer_check_flags_open",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'open'"),
        ),
        Index("ix_buyer_check_flags_status", "status", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    store_profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    window_days: Mapped[int] = mapped_column(SmallInteger)
    checks: Mapped[int] = mapped_column(Integer)
    numbers: Mapped[int] = mapped_column(Integer)
    orders: Mapped[int] = mapped_column(Integer)
    last_scan_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decision_reason: Mapped[str | None] = mapped_column(Text)
    sanction_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("user_sanctions.id"))


class AuditLog(UUIDPk, CreatedAt, Base):
    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_log_target", "target_type", "target_id"),)

    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    action: Mapped[str] = mapped_column(String(64))
    target_type: Mapped[str] = mapped_column(String(32))
    target_id: Mapped[str] = mapped_column(String(64))
    detail: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class Snapshot(UUIDPk, CreatedAt, Base):
    __tablename__ = "snapshots"
    __table_args__ = (Index("ix_snapshots_target", "target_type", "target_id"),)

    target_type: Mapped[str] = mapped_column(String(32))
    target_id: Mapped[uuid.UUID] = mapped_column()
    source_url: Mapped[str] = mapped_column(Text)
    final_url: Mapped[str | None] = mapped_column(Text)
    result: Mapped[str] = mapped_column(String(16))
    http_status: Mapped[int | None] = mapped_column(SmallInteger)
    title: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    image_url: Mapped[str | None] = mapped_column(Text)
    content_hash: Mapped[str | None] = mapped_column(String(64))
    html_key: Mapped[str | None] = mapped_column(String(256))
    screenshot_key: Mapped[str | None] = mapped_column(String(256))
    image_urls: Mapped[list[str] | None] = mapped_column(JSONB)


class ClientError(UUIDPk, CreatedAt, Base):
    __tablename__ = "client_errors"
    __table_args__ = (
        Index("ix_client_errors_created", "created_at"),
        CheckConstraint("source IN ('web', 'app')", name="source"),
    )

    source: Mapped[str] = mapped_column(String(8))
    context: Mapped[str] = mapped_column(String(24))
    message: Mapped[str] = mapped_column(String(500))
    stack: Mapped[str | None] = mapped_column(Text)
    route: Mapped[str | None] = mapped_column(String(200))
    build: Mapped[str | None] = mapped_column(String(64))
    request_id: Mapped[str | None] = mapped_column(String(64))
