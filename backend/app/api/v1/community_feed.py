"""Community discovery: feed tabs and filters, search, suggestions, verified-store
directory, store social pages."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1", tags=["community"])
