"""Claims are threads, not accusations.

DB-level rules (triggers in migration 0004), so no code path can break them:
- claims, claim_entries, evidence can't be deleted
- claim entries are immutable (only moderation status may change)
- a claim's core fields (who, against whom, direction) never change;
  the type may change (classification by AI / moderator)
- evidence content is frozen once uploaded; attached evidence can't move
- every entry needs at least one uploaded evidence (checked at commit)
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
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
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk

ACTIVE_CLAIM_STATUSES = ("submitted", "awaiting_response", "disputed")


class _Worded:
    """The words of a lookup row in the app's three languages (migration 0044): a short name and
    a description. The English description is `description` (the AI prompts read it); NULL = not
    worded yet in that language (the pages fall back to the app's own words). An admin edits them
    in /moderation/system > Listes."""

    name_fr: Mapped[str | None] = mapped_column(String(80))
    name_ar: Mapped[str | None] = mapped_column(String(80))
    name_en: Mapped[str | None] = mapped_column(String(80))
    description_fr: Mapped[str | None] = mapped_column(Text)
    description_ar: Mapped[str | None] = mapped_column(Text)


class EvidenceKind(_Worded, Base):
    __tablename__ = "evidence_kinds"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    description: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ClaimType(_Worded, Base):
    __tablename__ = "claim_types"
    __table_args__ = (
        CheckConstraint(
            "direction IN ('buyer_to_seller', 'seller_to_buyer', 'either', 'to_delivery')",
            name="direction",
        ),
    )

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    description: Mapped[str] = mapped_column(Text)
    direction: Mapped[str] = mapped_column(String(16))
    # List of groups; at least one evidence kind from EVERY group is required.
    # e.g. [["listing_screenshot"], ["item_photo", "unboxing_video"], ["chat_screenshot"]]
    required_evidence: Mapped[list[list[str]]] = mapped_column(JSONB)
    # Delivery reports: who may file this type ("buyer", "store"); None = anyone.
    reporter_roles: Mapped[list[str] | None] = mapped_column(JSONB)
    weight: Mapped[float] = mapped_column(Float, server_default=text("1.0"))
    response_window_days: Mapped[int] = mapped_column(SmallInteger, server_default=text("10"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ClaimOutcome(_Worded, Base):
    """How a claim ended. Worded as facts about what happened, never as a verdict."""

    __tablename__ = "claim_outcomes"
    __table_args__ = (
        CheckConstraint(
            "category IN ('resolved', 'unanswered', 'contested', 'dismissed')", name="category"
        ),
        CheckConstraint("set_by IN ('both_parties', 'moderator', 'system')", name="set_by"),
        CheckConstraint(
            "applies_to IN ('buyer_to_seller', 'seller_to_buyer', 'either', 'to_delivery')",
            name="applies_to",
        ),
    )

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    description: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(16))
    set_by: Mapped[str] = mapped_column(String(16))
    applies_to: Mapped[str] = mapped_column(String(16), server_default="either")
    # Multiplier on the claim's weight in the trust score (step 9).
    score_weight: Mapped[float] = mapped_column(Float)
    # Consequences for whoever filed the claim (applied by credibility, step 9).
    claimant_credibility_penalty: Mapped[float] = mapped_column(Float, server_default=text("0"))
    claimant_strike: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Claim(UUIDPk, Timestamps, Base):
    __tablename__ = "claims"
    __table_args__ = (
        CheckConstraint(
            "direction IN ('buyer_to_seller', 'seller_to_buyer', 'to_delivery')", name="direction"
        ),
        CheckConstraint(
            "reporter_role IS NULL OR reporter_role IN ('buyer', 'store')", name="reporter_role"
        ),
        CheckConstraint(
            "status IN ('submitted', 'awaiting_response', 'disputed', "
            "'resolved_by_agreement', 'unanswered', 'closed_by_moderation', "
            "'removed_by_moderation')",
            name="status",
        ),
        CheckConstraint("visibility IN ('private', 'pending_public', 'public')", name="visibility"),
        CheckConstraint("amount IS NULL OR amount >= 0", name="amount"),
        CheckConstraint(
            "classified_by IS NULL OR classified_by IN ('user', 'ai', 'moderator')",
            name="classified_by",
        ),
        # One active claim per reporter -> target and incident (CLM-1: another incident on the same
        # target, another day or another order, is a new claim; the same one twice is a double).
        Index(
            "uq_claims_active_pair",
            "claimant_user_id",
            "target_identifier_id",
            "incident_date",
            text("COALESCE(order_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
            unique=True,
            # Companies can have several open reports from one store (several parcels).
            postgresql_where=text(
                "status IN ('submitted', 'awaiting_response', 'disputed') "
                "AND (carrier_code IS NULL OR direction <> 'to_delivery')"
            ),
        ),
        Index("ix_claims_target_identifier", "target_identifier_id"),
        Index("ix_claims_target_cluster", "target_cluster_id"),
        Index(
            "uq_claims_case_number",
            "case_number",
            unique=True,
            postgresql_where=text("case_number IS NOT NULL"),
        ),
    )

    title: Mapped[str] = mapped_column(String(120))
    # NULL = unclassified: the user described it freely; AI (step 5) or a moderator
    # classifies it. The user may also pick a type up front.
    claim_type_code: Mapped[str | None] = mapped_column(ForeignKey("claim_types.code"))
    classified_by: Mapped[str | None] = mapped_column(String(16))  # user | ai | moderator
    direction: Mapped[str] = mapped_column(String(16))
    claimant_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    target_identifier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"))
    # Cluster at filing time. Lookups resolve the current cluster via the identifier.
    target_cluster_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clusters.id"))
    identifier_period_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("identifier_periods.id")
    )
    platform_code: Mapped[str | None] = mapped_column(ForeignKey("platforms.code"))
    # Claim filed from an order in the store's order book (e.g. refused parcel).
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id"))
    # Delivery reports: the company involved (also for reports against an agent).
    carrier_code: Mapped[str | None] = mapped_column(ForeignKey("carriers.code"))
    reporter_role: Mapped[str | None] = mapped_column(String(8))  # buyer | store
    # Another claim about the same incident (e.g. a buyer blamed for a "refused parcel"
    # reports the agent who never called).
    related_claim_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("claims.id"))
    # The storyline: [{"at": "2026-09-01T10:02", "event": "..."}], in the reporter's words.
    timeline: Mapped[list[dict] | None] = mapped_column(JSONB)
    incident_date: Mapped[date] = mapped_column(Date)
    amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))  # TND has millimes
    currency: Mapped[str] = mapped_column(String(3), server_default="TND")
    status: Mapped[str] = mapped_column(String(32), server_default="submitted")
    visibility: Mapped[str] = mapped_column(String(16), server_default="private")
    response_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # How it ended (facts, never verdicts). Set by mutual resolution or a moderator.
    outcome_code: Mapped[str | None] = mapped_column(ForeignKey("claim_outcomes.code"))
    outcome_reason: Mapped[str | None] = mapped_column(Text)
    # A moderator asked the claimant for more evidence (instead of dismissing).
    more_evidence_note: Mapped[str | None] = mapped_column(Text)
    more_evidence_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # AI fast-track: evidence checks passed the threshold, so the claim went live as
    # "under final review" before a moderator (who still does the final review).
    fast_tracked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # "Non vérifié": every required automatic check passed but the fast-track conditions
    # were not met; published at once, weight 0, waits for a moderator like a fast-tracked
    # claim (public states: services/public_disputes.py).
    unverified_published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Public short code of a dispute against a store or a delivery company (TL-2026-0143):
    # public URLs never carry the uuid. Set when the claim first becomes public.
    case_number: Mapped[str | None] = mapped_column(String(24))
    # Person names an AI provider found in the claim's texts: masked on the public pages.
    public_names: Mapped[list[str] | None] = mapped_column(JSONB)
    ai_confidence: Mapped[float | None] = mapped_column(Float)
    ai_checks: Mapped[dict | None] = mapped_column(JSONB)
    outcome_set_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    outcome_set_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Moderation: who is looking at it (so two moderators don't take the same claim),
    # and who approved it.
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    assigned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ClaimEntry(UUIDPk, CreatedAt, Base):
    __tablename__ = "claim_entries"
    __table_args__ = (
        CheckConstraint("role IN ('claimant', 'respondent', 'moderator')", name="role"),
        CheckConstraint(
            "entry_type IN ('opening', 'response', 'rebuttal', 'correction', "
            "'resolution_request', 'moderator_note')",
            name="entry_type",
        ),
        CheckConstraint("status IN ('visible', 'hidden_by_moderation')", name="status"),
        CheckConstraint("round BETWEEN 0 AND 20", name="round"),
    )

    claim_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("claims.id"), index=True)
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String(16))
    entry_type: Mapped[str] = mapped_column(String(24))
    round: Mapped[int] = mapped_column(SmallInteger)
    text: Mapped[str] = mapped_column(Text)
    language: Mapped[str | None] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(24), server_default="visible")


class Evidence(UUIDPk, CreatedAt, Base):
    __tablename__ = "evidence"
    __table_args__ = (
        CheckConstraint("status IN ('pending_upload', 'uploaded', 'rejected')", name="status"),
        CheckConstraint("strength_level BETWEEN 1 AND 3", name="strength_level"),
        CheckConstraint(
            "processing_status IN ('pending', 'done', 'skipped', 'failed')",
            name="processing_status",
        ),
        Index("ix_evidence_sha256", "sha256"),
    )

    uploader_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    entry_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("claim_entries.id"), index=True)
    kind_code: Mapped[str] = mapped_column(ForeignKey("evidence_kinds.code"))
    storage_key: Mapped[str] = mapped_column(String(256), unique=True)
    redacted_key: Mapped[str | None] = mapped_column(String(256))
    # The reporter's own masking before sending (CLM-3): boxes [{x, y, w, h}] in 0..1, the starting
    # point a moderator confirms before any masked copy is public.
    reporter_masks: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB)
    mime: Mapped[str] = mapped_column(String(64))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[bytes | None] = mapped_column(LargeBinary(32))
    status: Mapped[str] = mapped_column(String(16), server_default="pending_upload")
    # Same file already submitted by someone else (possible reuse across claims).
    duplicate_of_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("evidence.id"))
    strength_level: Mapped[int] = mapped_column(SmallInteger, server_default=text("1"))
    captured_in_app: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    exif: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    ocr_text: Mapped[str | None] = mapped_column(Text)
    extracted_fields: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    uploaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Background processing (metadata, fingerprint, blur suggestions).
    processing_status: Mapped[str] = mapped_column(String(16), server_default="pending")
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    # 64-bit perceptual hash (images): near-identical images have a small bit distance.
    phash: Mapped[int | None] = mapped_column(BigInteger, index=True)
    redaction_published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    redaction_published_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class ClaimResolution(UUIDPk, CreatedAt, Base):
    """One party proposes an outcome; it only applies once the other confirms."""

    __tablename__ = "claim_resolutions"
    __table_args__ = (
        CheckConstraint("proposed_role IN ('claimant', 'respondent')", name="proposed_role"),
        Index(
            "uq_claim_resolutions_open",
            "claim_id",
            unique=True,
            postgresql_where=text("accepted_at IS NULL AND cancelled_at IS NULL"),
        ),
    )

    claim_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("claims.id"), index=True)
    outcome_code: Mapped[str] = mapped_column(ForeignKey("claim_outcomes.code"))
    proposed_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    proposed_role: Mapped[str] = mapped_column(String(16))
    note: Mapped[str | None] = mapped_column(Text)
    accepted_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Redaction(UUIDPk, CreatedAt, Base):
    """A box to hide on an evidence image. Suggested by a detector, OCR or AI;
    only moderator-confirmed boxes are applied to the published copy."""

    __tablename__ = "redactions"
    __table_args__ = (
        CheckConstraint("source IN ('face_detector', 'ocr', 'ai', 'moderator')", name="source"),
        CheckConstraint(
            "kind IN ('face', 'phone', 'name', 'address', 'rib', 'plate', 'other')", name="kind"
        ),
        CheckConstraint("status IN ('suggested', 'confirmed', 'rejected')", name="status"),
        CheckConstraint("w > 0 AND h > 0 AND x >= 0 AND y >= 0", name="box"),
    )

    evidence_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("evidence.id"), index=True)
    source: Mapped[str] = mapped_column(String(16))
    kind: Mapped[str] = mapped_column(String(16))
    # Box in original image pixels.
    x: Mapped[int] = mapped_column(Integer)
    y: Mapped[int] = mapped_column(Integer)
    w: Mapped[int] = mapped_column(Integer)
    h: Mapped[int] = mapped_column(Integer)
    confidence: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(16), server_default="suggested")
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ClaimDraft(UUIDPk, Timestamps, Base):
    """A claim being written (CLM-2), kept on the account: the window's fields as they are, and the
    evidence already uploaded. A draft never publishes anything; filing a claim deletes it."""

    __tablename__ = "claim_drafts"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    evidence_ids: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ClaimView(Base):
    """When a reader last looked at a claim's thread (CLM-5: "moved since your last visit")."""

    __tablename__ = "claim_views"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    claim_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("claims.id"), primary_key=True)
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))


class DisputeFollow(UUIDPk, CreatedAt, Base):
    """A reader (not a party) follows a public dispute (THR-5); unfollow sets removed_at."""

    __tablename__ = "dispute_follows"
    __table_args__ = (
        Index(
            "uq_dispute_follows_live",
            "user_id",
            "claim_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    claim_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("claims.id"), index=True)
    last_notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
