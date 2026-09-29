from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import health
from app.api.v1 import (
    admin,
    appeals,
    auth,
    claims,
    commerce,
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
    stores,
)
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
