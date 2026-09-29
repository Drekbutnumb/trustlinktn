"""Import every model module here so Alembic sees all tables."""

from app.models import (  # noqa: F401
    claims,
    commerce,
    credibility,
    identity,
    images,
    ownership,
    system,
    users,
)
