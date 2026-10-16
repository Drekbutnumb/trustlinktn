"""Import every model module here so Alembic sees all tables."""

from app.models import (  # noqa: F401
    ai,
    catalogue,
    checks,
    claims,
    commerce,
    community,
    credibility,
    home,
    identity,
    images,
    messaging,
    ownership,
    proofs,
    saved,
    stores,
    system,
    users,
)
