"""Users, OTP challenges, devices, sessions.

A user's phone is an identity-core identifier: the same node others may report.
That's what makes self-check work (verify your number -> see claims against it).
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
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
from app.models.base import CreatedAt, Timestamps, UUIDPk, Worded


class Role(Worded, Base):
    __tablename__ = "roles"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    description: Mapped[str] = mapped_column(Text)


class User(UUIDPk, Timestamps, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'suspended', 'deleted')", name="status"),
        CheckConstraint("language IN ('ar', 'fr', 'en')", name="language"),
        CheckConstraint("nickname ~ '^[a-z0-9._]{3,20}$'", name="nickname_format"),
        CheckConstraint("account_type IN ('buyer', 'store')", name="account_type"),
        # Accounts created before the sign-up form (0022) have none of the new fields.
        Index(
            "uq_users_nickname",
            "nickname",
            unique=True,
            postgresql_where=text("nickname IS NOT NULL"),
        ),
        Index(
            "uq_users_email_hmac",
            "email_hmac",
            unique=True,
            postgresql_where=text("email_hmac IS NOT NULL"),
        ),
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
    # Sign-up form (0022). Full name and email are private (the user + staff): encrypted,
    # email also HMAC'd for sign-in lookup and uniqueness. Nickname is the public name,
    # stored lowercase. The phone stays private for everyone (stores publish a separate
    # business number, see StoreBusinessPhone).
    full_name_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary)
    nickname: Mapped[str | None] = mapped_column(String(20))
    email_hmac: Mapped[bytes | None] = mapped_column(LargeBinary(32))
    email_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary)
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_hash: Mapped[str | None] = mapped_column(String(255))  # argon2id
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    account_type: Mapped[str | None] = mapped_column(String(8))  # picked at sign-up
    # The public profile (ACC-1): one line about oneself and a colour (a store tint code).
    # Opt-in switches live in `preferences["profile"]`.
    bio: Mapped[str | None] = mapped_column(String(120))
    profile_tint_code: Mapped[str | None] = mapped_column(ForeignKey("store_tints.code"))
    # A nickname changes once every `nickname_change_days` (ACC-3).
    nickname_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Account deletion (ACC-7): asked, then done by a job at `deletion_due_at` unless she signs in
    # again before (that cancels it). Done = `deleted_at` + status "deleted"; her disputes stay,
    # without her name.
    deletion_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deletion_due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class UserHide(UUIDPk, CreatedAt, Base):
    """ "Comptes que vous ne voulez plus voir" (ACC-7): their posts and comments no longer show to
    her. Only what she reads changes: never a report, a sanction, a tier or a fact. Removing it
    keeps the row (`removed_at`)."""

    __tablename__ = "user_hides"
    __table_args__ = (
        CheckConstraint("user_id <> hidden_user_id", name="not_self"),
        Index(
            "uq_user_hides_live",
            "user_id",
            "hidden_user_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    hidden_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DataExport(UUIDPk, CreatedAt, Base):
    """ "Mes données" (ACC-7): one copy of what TrustLinkTN keeps on her, built by a job into one
    file in the object store, downloadable by her until `expires_at`."""

    __tablename__ = "data_exports"
    __table_args__ = (
        CheckConstraint("status IN ('queued', 'ready', 'failed', 'expired')", name="status"),
        Index("ix_data_exports_user", "user_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(16), server_default="queued")
    ready_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    object_key: Mapped[str | None] = mapped_column(String(300))
    size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    error: Mapped[str | None] = mapped_column(String(200))


class EmailToken(UUIDPk, CreatedAt, Base):
    """Single-use email link (confirm the address; later: password reset). Stored hashed."""

    __tablename__ = "email_tokens"
    __table_args__ = (
        CheckConstraint("purpose IN ('verify_email')", name="purpose"),
        Index("ix_email_tokens_user", "user_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    email_hmac: Mapped[bytes] = mapped_column(LargeBinary(32))  # the address it was sent to
    token_hash: Mapped[bytes] = mapped_column(LargeBinary(32), unique=True)
    purpose: Mapped[str] = mapped_column(String(16), server_default="verify_email")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StoreBusinessPhone(UUIDPk, CreatedAt, Base):
    """The number a verified store chooses to show publicly (store page, trust card),
    confirmed by SMS code. Separate from the owner's own phone, which stays private.
    One active number per store; replacing or removing keeps the old row (removed_at)."""

    __tablename__ = "store_business_phones"
    __table_args__ = (
        Index(
            "uq_store_business_phones_active",
            "profile_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    identifier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"))
    added_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_reason: Mapped[str | None] = mapped_column(String(32))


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
    # Never written: the phone app's push tokens live in `push_devices` (0047), one per sign-in.
    push_token: Mapped[str | None] = mapped_column(Text)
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


class PushDevice(UUIDPk, CreatedAt, Base):
    """A phone of the app that receives push notifications: its Expo push token, for one sign-in.

    The token belongs to the sign-in it was registered from (`session_family_id`: the family of
    refresh tokens, stable while they rotate; `device_id` when that sign-in sent a device key) and
    stops with it: the sign-out, signing that device out from the settings, signing the other
    devices out, a suspension or an admin that signs every device out, an account deletion asked
    for. Expo answering `DeviceNotRegistered` (the app was removed) stops it too. Stopping keeps
    the row (`revoked_at`, `revoked_reason`). One live row per token: a phone that signs in to
    another account takes its token there (services/push/devices.py)."""

    __tablename__ = "push_devices"
    __table_args__ = (
        CheckConstraint("platform IN ('android', 'ios')", name="platform"),
        Index(
            "uq_push_devices_live_token",
            "token",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    token: Mapped[str] = mapped_column(String(255))  # ExponentPushToken[...] / ExpoPushToken[...]
    platform: Mapped[str] = mapped_column(String(8))
    device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("devices.id", ondelete="SET NULL")
    )
    session_family_id: Mapped[uuid.UUID] = mapped_column(index=True)
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_reason: Mapped[str | None] = mapped_column(String(32))


class UserSanction(UUIDPk, CreatedAt, Base):
    """A restriction on a user, from staff or automatic (strikes). Never deleted:
    lifting keeps the record."""

    __tablename__ = "user_sanctions"
    __table_args__ = (
        CheckConstraint(
            # buyer_checks_revoked (migration 0053): no buyer reports, the other lookups stay
            "kind IN ('filing_suspended', 'lookups_suspended', 'account_suspended', "
            "'buyer_checks_revoked')",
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


class UserAddress(UUIDPk, Timestamps, Base):
    """A saved delivery address (ACC-5): the address, the recipient and a second phone are
    encrypted together (`details_encrypted`, JSON, like an order's delivery); the governorate and
    the city stay readable for the fee. One default per account. Soft-deleted.
    """

    __tablename__ = "user_addresses"
    __table_args__ = (
        Index(
            "uq_user_addresses_default",
            "user_id",
            unique=True,
            postgresql_where=text("is_default AND removed_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    label: Mapped[str | None] = mapped_column(String(40))  # "Maison", "Travail"
    governorate_code: Mapped[str] = mapped_column(ForeignKey("governorates.code"))
    city: Mapped[str | None] = mapped_column(String(80))
    details_encrypted: Mapped[bytes] = mapped_column(LargeBinary)
    note: Mapped[str | None] = mapped_column(String(200))  # a word for the delivery person
    is_default: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
