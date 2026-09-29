"""The AI system: provider cache, internal model registry, predictions log, feedback,
assistant messages, platform-watcher alerts, Derja glossary.

AI output is data about evidence and content, never a verdict about people.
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
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class AiCache(Base):
    """External AI answers by input hash: the same question never costs twice, and a
    rehearsed demo replays even when the free quota is gone."""

    __tablename__ = "ai_cache"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)  # sha256 hex
    task: Mapped[str] = mapped_column(String(32))
    provider: Mapped[str] = mapped_column(String(24))
    model: Mapped[str] = mapped_column(String(64))
    prompt_version: Mapped[str] = mapped_column(String(16))
    response: Mapped[dict[str, Any]] = mapped_column(JSONB)
    hits: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    last_hit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AiModel(UUIDPk, CreatedAt, Base):
    """Internal (local, trained on our data) model versions."""

    __tablename__ = "ai_models"
    __table_args__ = (
        UniqueConstraint("name", "version"),
        Index("uq_ai_models_active", "name", unique=True, postgresql_where=text("active")),
    )

    name: Mapped[str] = mapped_column(String(48))  # claim_type, accusation, help_intent...
    version: Mapped[int] = mapped_column(Integer)
    samples: Mapped[int] = mapped_column(Integer)
    metrics: Mapped[dict[str, Any]] = mapped_column(JSONB)  # accuracy, per class, ...
    storage_key: Mapped[str] = mapped_column(String(256))  # the serialized model
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    trained_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    notes: Mapped[str | None] = mapped_column(Text)


class AiPrediction(UUIDPk, CreatedAt, Base):
    """Every AI output (append-only): what, which model/provider, confidence, why."""

    __tablename__ = "ai_predictions"
    __table_args__ = (
        CheckConstraint("source IN ('internal', 'external', 'rules')", name="source"),
        Index("ix_ai_predictions_target", "target_type", "target_id"),
        Index("ix_ai_predictions_task_created", "task", "created_at"),
    )

    task: Mapped[str] = mapped_column(String(32))
    source: Mapped[str] = mapped_column(String(8))
    model: Mapped[str] = mapped_column(String(64))  # "claim_type@v3" or "gemini/<model>"
    target_type: Mapped[str | None] = mapped_column(String(24))
    target_id: Mapped[uuid.UUID | None] = mapped_column()
    output: Mapped[dict[str, Any]] = mapped_column(JSONB)
    confidence: Mapped[float | None] = mapped_column(Float)
    latency_ms: Mapped[int | None] = mapped_column(Integer)


class AiFeedback(UUIDPk, CreatedAt, Base):
    """Signals the AI learns from: not interested, helpful / unhelpful answer, a
    moderator's correction, a clicked suggestion..."""

    __tablename__ = "ai_feedback"
    __table_args__ = (Index("ix_ai_feedback_signal", "signal", "created_at"),)

    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    signal: Mapped[str] = mapped_column(String(32))
    target_type: Mapped[str | None] = mapped_column(String(24))
    target_id: Mapped[uuid.UUID | None] = mapped_column()
    detail: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class AssistantMessage(UUIDPk, CreatedAt, Base):
    __tablename__ = "assistant_messages"
    __table_args__ = (
        CheckConstraint("role IN ('user', 'assistant')", name="role"),
        Index("ix_assistant_messages_conv", "conversation_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    conversation_id: Mapped[uuid.UUID] = mapped_column()
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    # sources, suggested actions, which engine answered (internal / external / rules)
    meta: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class WatcherAlert(UUIDPk, CreatedAt, Base):
    """Platform watcher findings for the admin (spikes, vote rings, stuck jobs...)."""

    __tablename__ = "watcher_alerts"
    __table_args__ = (
        CheckConstraint("severity IN ('info', 'attention')", name="severity"),
        Index("ix_watcher_alerts_open", "created_at", postgresql_where=text("resolved_at IS NULL")),
    )

    kind: Mapped[str] = mapped_column(String(48))
    severity: Mapped[str] = mapped_column(String(16), server_default="info")
    subject_type: Mapped[str | None] = mapped_column(String(24))
    subject_id: Mapped[uuid.UUID | None] = mapped_column()
    # Stable key so the same finding isn't raised twice while open.
    dedup_key: Mapped[str] = mapped_column(String(128), index=True)
    detail: Mapped[dict[str, Any]] = mapped_column(JSONB)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class DerjaTerm(Base):
    """Derja / Arabizi glossary; grows as moderators confirm words."""

    __tablename__ = "derja_terms"

    term: Mapped[str] = mapped_column(String(64), primary_key=True)  # as written (lowercase)
    normalized: Mapped[str] = mapped_column(String(64))  # canonical form / French gloss
    meaning: Mapped[str | None] = mapped_column(Text)
    category: Mapped[str | None] = mapped_column(String(32))  # payment, delivery, insult...
    added_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
