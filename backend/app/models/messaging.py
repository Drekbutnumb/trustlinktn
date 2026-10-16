"""Conversations and tickets (build map section 7b: MSG-1…6, TKT-1).

A conversation exists only around a product (a question before ordering) or an order, never as
free chat between strangers. One per order; one per buyer and product for a question. Its two
sides are the buyer and the store (the store's account answers as the store). Messages are
append-only: a moderator may remove one after a reported message (`removed_at`), nobody edits.
The order's own events are not copied here: the API merges them into the stream when it reads
(MSG-4). A conversation closes `conversation_close_days` after its order is finished and stays
readable.

A ticket is for the platform and the communities (anyone can report anyone or anything); a
problem with an order is a dispute. Subjects, reasons and states are lookup tables; proof is
required when the subject says so (a store, a buyer, a delivery company). The reported side never
sees the author. Proof files are private evidence rows (`ticket_attachments`), uploaded like a
claim's evidence.
"""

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

# ---------- conversations ----------


class ConversationKind(_Labelled, Base):
    """question (about a product, before ordering) or order."""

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
    # The store's account that answers (the product's owner, the order's seller).
    store_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id"))
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id"))
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Each side's last read: unread = the other side's messages after it; "vu" = read after mine.
    buyer_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    store_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Set when the order is finished (finished + `conversation_close_days`); then read-only.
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
    # Already guarded: label words refused before saving, phone numbers masked (`masked`).
    body: Mapped[str | None] = mapped_column(Text)
    # One photo (a `media` row uploaded by the author), private to the two sides and staff.
    media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"), unique=True)
    masked: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # A store asking to be paid before delivery: the buyer sees a warning, never a block.
    pay_first: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))


class ConversationAutoReply(UUIDPk, CreatedAt, Base):
    """A store's automatic answer in a conversation (Réglages, "Réponse automatique la nuit"):
    written by the platform for the store, at most once per conversation and quiet window. Kept
    apart from the messages on purpose: it is no answer of the store's, so it never counts in the
    store's reply time and never marks a buyer's message read or answered. The stream shows it as
    a message of the store's side (services/store_today/night_reply.py)."""

    __tablename__ = "conversation_auto_replies"
    __table_args__ = (Index("ix_conversation_auto_replies_conv", "conversation_id", "created_at"),)

    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id"))
    kind: Mapped[str] = mapped_column(String(16))  # `night`
    body: Mapped[str] = mapped_column(Text)


class ReadyReply(UUIDPk, Timestamps, Base):
    """A store's ready reply (MSG-5), with variables like {prenom}, {commande}, {jour}."""

    __tablename__ = "ready_replies"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    title: Mapped[str] = mapped_column(String(64))
    body: Mapped[str] = mapped_column(Text)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# ---------- tickets ----------


class TicketSubject(_Labelled, Base):
    """What a ticket is about: product, store, buyer, post, comment, review, message,
    delivery_company, my_account, bug_idea."""

    __tablename__ = "ticket_subjects"

    # The kind of thing "which one" points at (null: nothing to point at, e.g. my account).
    target_type: Mapped[str | None] = mapped_column(String(24))
    proof_required: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class TicketReason(_Labelled, Base):
    """The reasons a subject offers (a list that follows the subject)."""

    __tablename__ = "ticket_reasons"

    subject_code: Mapped[str] = mapped_column(ForeignKey("ticket_subjects.code"), index=True)


class TicketStatus(_Labelled, Base):
    """received → in_progress → handled. `open`: still waiting for the platform."""

    __tablename__ = "ticket_statuses"

    open: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class Ticket(UUIDPk, Timestamps, Base):
    __tablename__ = "tickets"
    __table_args__ = (
        Index("ix_tickets_status", "status_code", "created_at"),
        Index("ix_tickets_target", "target_type", "target_id"),
    )

    # Shown to the author ("T-48213").
    number: Mapped[str] = mapped_column(String(16), unique=True)
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    subject_code: Mapped[str] = mapped_column(ForeignKey("ticket_subjects.code"))
    reason_code: Mapped[str] = mapped_column(ForeignKey("ticket_reasons.code"))
    # Which one: a known thing (type + id), or a pasted link; nothing for my account / a bug.
    target_type: Mapped[str | None] = mapped_column(String(24))
    target_id: Mapped[uuid.UUID | None] = mapped_column()
    target_url: Mapped[str | None] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    status_code: Mapped[str] = mapped_column(
        ForeignKey("ticket_statuses.code"), server_default="received"
    )
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    handled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # A ticket about community content also files a content report (the existing queues and rules).
    content_report_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("content_reports.id"))


class TicketAttachment(UUIDPk, CreatedAt, Base):
    """A proof file of a ticket: a private evidence row (never public, never shown to the
    reported side)."""

    __tablename__ = "ticket_attachments"
    __table_args__ = (UniqueConstraint("evidence_id"),)

    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tickets.id"), index=True)
    evidence_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("evidence.id"))


class TicketMessage(UUIDPk, CreatedAt, Base):
    """The ticket's thread: the author and the platform (staff), append-only."""

    __tablename__ = "ticket_messages"

    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tickets.id"), index=True)
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    from_staff: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    body: Mapped[str] = mapped_column(Text)
