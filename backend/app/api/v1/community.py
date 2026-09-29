"""Communities API: communities, posts, comments, media, reactions, feed, follows,
content reports and the moderators' content queue."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1", tags=["community"])
