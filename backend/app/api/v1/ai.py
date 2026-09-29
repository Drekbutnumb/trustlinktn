"""AI API: assistant, claim helper, translation, suggestions, AI dashboard (admin)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])
