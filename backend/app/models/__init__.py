"""Import every model module here so Alembic sees all tables."""

from app.models import (  # noqa: F401
    ai,
    claims,
    commerce,
    community,
    credibility,
    identity,
    images,
    ownership,
    stores,
    system,
    users,
)
