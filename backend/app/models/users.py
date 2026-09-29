"""Users, OTP challenges, devices, sessions.

A user's phone is an identity-core identifier: the same node others may report.
That's what makes self-check work (verify your number -> see claims against it).
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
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
from app.models.base import CreatedAt, Timestamps, UUIDPk


class Role(Base):
    __tablename__ = "roles"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    description: Mapped[str] = mapped_column(Text)


class User(UUIDPk, Timestamps, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'suspended', 'deleted')", name="status"),
        CheckConstraint("language IN ('ar', 'fr', 'en')", name="language"),
    )

    phone_identifier_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("identifiers.id"), unique=True
    )
    role_code: Mapped[str] = mapped_column(ForeignKey("roles.code"), server_default="user")
    status: Mapped[str] = mapped_column(String(16), server_default="active")
    display_name: Mapped[str | None] = mapped_column(String(64))
    language: Mapped[str] = mapped_column(String(2), server_default="ar")
    last_active_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # e.g. {"personalization": true, "tour_done": ["buyer"], "theme": "dark"}
    preferences: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))


class OtpChallenge(UUIDPk, CreatedAt, Base):
    __tablename__ = "otp_challenges"
    __table_args__ = (Index("ix_otp_challenges_phone_created", "phone_hmac", "created_at"),)

    phone_hmac: Mapped[bytes] = mapped_column(LargeBinary(32))
    code_hash: Mapped[bytes] = mapped_column(LargeBinary(32))
    purpose: Mapped[str] = mapped_column(String(16))
    attempts: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    max_attempts: Mapped[int] = mapped_column(SmallInteger)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ip_hash: Mapped[bytes | None] = mapped_column(LargeBinary(32))


class Device(UUIDPk, Base):
    __tablename__ = "devices"
    __table_args__ = (
        UniqueConstraint("user_id", "device_key_hash"),
        CheckConstraint("platform IN ('web', 'android', 'ios', 'other')", name="platform"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    # Random id the client generates once and keeps; hashed here.
    device_key_hash: Mapped[bytes] = mapped_column(LargeBinary(32))
    platform: Mapped[str] = mapped_column(String(16), server_default="web")
    user_agent: Mapped[str | None] = mapped_column(String(512))
    ip_hash: Mapped[bytes | None] = mapped_column(LargeBinary(32))
    push_token: Mapped[str | None] = mapped_column(Text)  # mobile app, later
    first_seen: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    last_seen: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )


class Session(UUIDPk, CreatedAt, Base):
    """One refresh token. Rotated on every use; reuse of an old one revokes the family."""

    __tablename__ = "sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    device_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("devices.id"))
    family_id: Mapped[uuid.UUID] = mapped_column(index=True)
    refresh_token_hash: Mapped[bytes] = mapped_column(LargeBinary(32), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_reason: Mapped[str | None] = mapped_column(String(32))
    replaced_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("sessions.id"))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class UserSanction(UUIDPk, CreatedAt, Base):
    """A restriction on a user, from staff or automatic (strikes). Never deleted:
    lifting keeps the record."""

    __tablename__ = "user_sanctions"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('filing_suspended', 'lookups_suspended', 'account_suspended')",
            name="kind",
        ),
        CheckConstraint("source IN ('staff', 'strikes')", name="source"),
        Index("ix_user_sanctions_active", "user_id", postgresql_where=text("lifted_at IS NULL")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(24))
    source: Mapped[str] = mapped_column(String(16), server_default="staff")
    reason: Mapped[str] = mapped_column(Text)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # None = until lifted
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    lifted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lifted_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    lift_reason: Mapped[str | None] = mapped_column(Text)
