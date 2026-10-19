import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk
from app.models.stores import _Labelled


class ConversationKind(_Labelled, Base):
    __tablename__ = "conversation_kinds"


class Conversation(UUIDPk, Timestamps, Base):
    __tablename__ = "conversations"
    __table_args__ = (
        CheckConstraint("product_id IS NOT NULL OR order_id IS NOT NULL", name="about"),
        Index(
            "uq_conversations_order",
            "order_id",
            unique=True,
            postgresql_where=text("order_id IS NOT NULL"),
        ),
        Index(
            "uq_conversations_question",
            "buyer_user_id",
            "product_id",
            unique=True,
            postgresql_where=text("order_id IS NULL"),
        ),
        Index("ix_conversations_buyer", "buyer_user_id", "last_message_at"),
        Index("ix_conversations_store", "store_profile_id", "last_message_at"),
    )

    kind_code: Mapped[str] = mapped_column(ForeignKey("conversation_kinds.code"))
    buyer_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    store_profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    store_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id"))
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id"))
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    buyer_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    store_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closes_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ConversationMessage(UUIDPk, CreatedAt, Base):
    __tablename__ = "conversation_messages"
    __table_args__ = (
        CheckConstraint("side IN ('buyer', 'store')", name="side"),
        CheckConstraint("body IS NOT NULL OR media_id IS NOT NULL", name="not_empty"),
        Index("ix_conversation_messages_conv", "conversation_id", "created_at"),
    )

    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id"))
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    side: Mapped[str] = mapped_column(String(8))
    body: Mapped[str | None] = mapped_column(Text)
    media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"), unique=True)
    masked: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    pay_first: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class ConversationAutoReply(UUIDPk, CreatedAt, Base):
    __tablename__ = "conversation_auto_replies"
    __table_args__ = (Index("ix_conversation_auto_replies_conv", "conversation_id", "created_at"),)

    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id"))
    kind: Mapped[str] = mapped_column(String(16))
    body: Mapped[str] = mapped_column(Text)


class ReadyReply(UUIDPk, Timestamps, Base):
    __tablename__ = "ready_replies"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    title: Mapped[str] = mapped_column(String(64))
    body: Mapped[str] = mapped_column(Text)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TicketSubject(_Labelled, Base):
    __tablename__ = "ticket_subjects"

    target_type: Mapped[str | None] = mapped_column(String(24))
    proof_required: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class TicketReason(_Labelled, Base):
    __tablename__ = "ticket_reasons"

    subject_code: Mapped[str] = mapped_column(ForeignKey("ticket_subjects.code"), index=True)


class TicketStatus(_Labelled, Base):
    __tablename__ = "ticket_statuses"

    open: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class Ticket(UUIDPk, Timestamps, Base):
    __tablename__ = "tickets"
    __table_args__ = (
        Index("ix_tickets_status", "status_code", "created_at"),
        Index("ix_tickets_target", "target_type", "target_id"),
    )

    number: Mapped[str] = mapped_column(String(16), unique=True)
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    subject_code: Mapped[str] = mapped_column(ForeignKey("ticket_subjects.code"))
    reason_code: Mapped[str] = mapped_column(ForeignKey("ticket_reasons.code"))
    target_type: Mapped[str | None] = mapped_column(String(24))
    target_id: Mapped[uuid.UUID | None] = mapped_column()
    target_url: Mapped[str | None] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    status_code: Mapped[str] = mapped_column(
        ForeignKey("ticket_statuses.code"), server_default="received"
    )
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    handled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    content_report_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("content_reports.id"))


class TicketAttachment(UUIDPk, CreatedAt, Base):
    __tablename__ = "ticket_attachments"
    __table_args__ = (UniqueConstraint("evidence_id"),)

    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tickets.id"), index=True)
    evidence_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("evidence.id"))


class TicketMessage(UUIDPk, CreatedAt, Base):
    __tablename__ = "ticket_messages"

    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tickets.id"), index=True)
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    from_staff: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    body: Mapped[str] = mapped_column(Text)
