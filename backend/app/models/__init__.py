"""Import every model module here so Alembic sees all tables."""

from app.models import claims, identity, system, users  # noqa: F401
