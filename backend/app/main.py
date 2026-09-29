from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import health
from app.api.v1 import (
    admin,
    ai,
    appeals,
    auth,
    claims,
    commerce,
    community,
    community_feed,
    community_moderation,
    dev,
    evidence,
    images,
    internal_identity,
    lookup,
    me,
    moderation_claims,
    moderation_evidence,
    moderation_scores,
    moderation_users,
    outcomes,
    public,
    reference,
    stores,
)
from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.db import engine
from app.redis_client import create_redis
from app.storage import create_s3_client


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.redis = create_redis()
    app.state.s3 = create_s3_client()
    app.state.s3_public = create_s3_client(public=True)
    yield
    await app.state.redis.aclose()
    await engine.dispose()


app = FastAPI(title="TrustLinkTN API", version="0.1.0", lifespan=lifespan)
install_error_handlers(app)
# The web app (Next.js on :3000) calls the API from the browser. Credentials: the web
# refresh token is an httpOnly cookie.
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(health.router)
app.include_router(auth.router)
app.include_router(me.router)
app.include_router(evidence.router)
app.include_router(claims.router)
app.include_router(lookup.router)
app.include_router(outcomes.router)
app.include_router(moderation_evidence.router)
app.include_router(stores.router)
app.include_router(moderation_users.router)
app.include_router(moderation_claims.router)
app.include_router(admin.router)
app.include_router(appeals.router)
app.include_router(moderation_scores.router)
app.include_router(images.router)
app.include_router(commerce.router)
app.include_router(public.router)
app.include_router(internal_identity.router)
app.include_router(reference.router)
# Modules (switchable in .env).
if get_settings().community_enabled:
    app.include_router(community.router)
    app.include_router(community_feed.router)
    app.include_router(community_moderation.router)
if get_settings().ai_enabled:
    app.include_router(ai.router)
# Demo tools: every route 404s (and is hidden from the docs) unless APP_ENV=dev + DEMO_TOOLS.
app.include_router(dev.router, include_in_schema=get_settings().demo_tools_enabled)
