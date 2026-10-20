import uuid
from datetime import date

from sqlalchemy import CheckConstraint, Date, ForeignKey, Index, Integer, LargeBinary, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class LookalikeCheck(UUIDPk, CreatedAt, Base):
    __tablename__ = "lookalike_checks"
    __table_args__ = (
        CheckConstraint("source IN ('lookup', 'card')", name="source"),
        Index("ix_lookalike_checks_store", "verified_profile_id", "created_at"),
    )

    verified_profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    page_hmac: Mapped[bytes] = mapped_column(LargeBinary(32))
    page_profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    source: Mapped[str] = mapped_column(String(8))


class RefusalCount(Base):
    __tablename__ = "refusal_counts"
    __table_args__ = (CheckConstraint("count >= 0", name="count"),)

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    place: Mapped[str] = mapped_column(String(16), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
