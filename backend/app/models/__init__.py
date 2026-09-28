"""Import every model module here so Alembic sees all tables."""

from app.models import claims, credibility, identity, ownership, system, users  # noqa: F401
