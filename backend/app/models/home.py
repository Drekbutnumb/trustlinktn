"""The home page's own rows (build map section 3): a reader's marks on the public disputes feed
("pas intéressé"), the guided tours an account has seen and where its guide "Premiers pas" stands.
Everything else on the home is computed from claims, orders, ratings and communities."""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects.postgresql import JSONB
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


class UserGuide(Base):
    """Where an account's guide stands (docs/contracts/guide.md, "Premiers pas"): one row per
    account and guide (`guide` "start" today), created by its first action (no row: `new`).

    `status`: new | active (a chapter under way: `chapter`, `step`) | later ("Plus tard": back at
    the next sign-in, `later_count` times at most the setting `guide_later_max`; `later_session_id`
    is the sign-in it was chosen in) | dismissed ("Ne plus afficher": never by itself again) |
    finished. `track` is the account's track when the row last changed (buyer | store_pending |
    store): a store verified after it finished gets its chapter once. The steps are the app's
    (`chapter`, `step` are its keys; the server does not know the list)."""

    __tablename__ = "user_guides"
    __table_args__ = (
        CheckConstraint(
            "status IN ('new', 'active', 'later', 'dismissed', 'finished')", name="status"
        ),
        CheckConstraint("later_count >= 0", name="later_count"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    guide: Mapped[str] = mapped_column(String(32), primary_key=True)
    status: Mapped[str] = mapped_column(String(16), server_default="new")
    track: Mapped[str | None] = mapped_column(String(16))
    chapter: Mapped[str | None] = mapped_column(String(32))
    step: Mapped[str | None] = mapped_column(String(48))
    chapters_done: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    later_count: Mapped[int] = mapped_column(Integer, server_default="0")
    later_session_id: Mapped[str | None] = mapped_column(String(64))
    # the sign-in the guide last moved in (start, step, restart, a chapter done): "Reprendre"
    # opens by itself at another sign-in only (migration 0056)
    active_session_id: Mapped[str | None] = mapped_column(String(64))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    dismissed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
