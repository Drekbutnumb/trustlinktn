"""The home page's own rows (build map section 3): a reader's marks on the public disputes feed
("pas intéressé") and the guided tours an account has seen. Everything else on the home is
computed from claims, orders, ratings and communities."""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class DisputeFeedMark(UUIDPk, CreatedAt, Base):
    """A reader's mark on one public dispute of the feed (HOME-6). `not_interested` hides it
    from that reader's feed; undo sets `removed_at` (history kept, never deleted)."""

    __tablename__ = "dispute_feed_marks"
    __table_args__ = (
        CheckConstraint("kind IN ('not_interested')", name="kind"),
        # One live mark per reader, dispute and kind.
        Index(
            "uq_dispute_feed_marks_live",
            "user_id",
            "claim_id",
            "kind",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    claim_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("claims.id"), index=True)
    kind: Mapped[str] = mapped_column(String(24), server_default="not_interested")
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class UserTour(Base):
    """A guided tour (or first-visit hint) an account has seen (HOME-7): `key` is a code the app
    chooses ("home", "home.communities"...), so a new tour is a new key, never a schema change."""

    __tablename__ = "user_tours"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    key: Mapped[str] = mapped_column(String(48), primary_key=True)
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))
