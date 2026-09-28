"""Import every model module here so Alembic sees all tables."""

from app.models import identity, users  # noqa: F401
