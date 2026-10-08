import uuid
from datetime import datetime

from sqlalchemy import DateTime, String, Text, Uuid, func, text
from sqlalchemy.orm import Mapped, mapped_column


class UUIDPk:
    # uuidv7() is built into PostgreSQL 18: time-ordered, index-friendly.
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, server_default=text("uuidv7()"))


class CreatedAt:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Timestamps(CreatedAt):
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Named:
    """A lookup row's short name in the app's three languages (migrations 0044, 0045). NULL = not
    worded yet in that language (the pages fall back to the older English field or to the app's
    own words). Rows born with their three names use `stores._Labelled` instead."""

    name_fr: Mapped[str | None] = mapped_column(String(80))
    name_ar: Mapped[str | None] = mapped_column(String(80))
    name_en: Mapped[str | None] = mapped_column(String(80))


class Worded(Named):
    """A short name and a description per language. The English description is the row's
    `description` column (the AI prompts read some of them)."""

    description_fr: Mapped[str | None] = mapped_column(Text)
    description_ar: Mapped[str | None] = mapped_column(Text)
