"""Model registry: versions in `ai_models`, serialized models in object storage
(key ai-models/{name}/v{n}-{token}.joblib), loaded models cached per process.

One active version per model (partial unique index). Activating another version (a
newer one, or a rollback) is instant: the next prediction loads it. A model that has
never been trained is trained from the seed files on first use (own transaction,
committed at once, under an advisory lock so two processes never train it twice).
"""

import asyncio
import logging
import secrets
import time
from collections import OrderedDict
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession
from sqlalchemy.ext.asyncio import AsyncEngine as _AsyncEngine

from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.models.ai import AiModel
from app.models.claims import ClaimType
from app.services.ai.textmodel import LoadedModel, load_artifact
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

CACHE_SIZE = 8  # loaded models kept in memory (a few MB each)
BOOTSTRAP_RETRY_SECONDS = 60
TYPES_TTL_SECONDS = 60

_s3: Any = None
_bucket: str | None = None
_cache: OrderedDict[Any, LoadedModel] = OrderedDict()
_load_locks: dict[Any, asyncio.Lock] = {}
_bootstrap_locks: dict[str, asyncio.Lock] = {}
_bootstrap_failed: dict[str, float] = {}
_types: tuple[float, list[tuple[str, str, list[str] | None]]] | None = None


# ---------- storage ----------


def use_store(s3: Any = None, bucket: str | None = None) -> None:
    """Point the registry at a given S3 client / bucket (tests). None = defaults:
    a client from settings and S3_BUCKET_EVIDENCE."""
    global _s3, _bucket
    _s3, _bucket = s3, bucket


def _client() -> Any:
    global _s3
    if _s3 is None:
        from app.storage import create_s3_client

        _s3 = create_s3_client()
    return _s3


def bucket() -> str:
    return _bucket or get_settings().s3_bucket_evidence


def new_storage_key(name: str, version: int) -> str:
    # A random suffix: a test database or a restored backup can never overwrite a
    # file another database's registry points to.
    return f"ai-models/{name}/v{version}-{secrets.token_hex(4)}.joblib"


async def upload(key: str, data: bytes) -> None:
    await asyncio.to_thread(
        _client().put_object,
        Bucket=bucket(),
        Key=key,
        Body=data,
        ContentType="application/octet-stream",
    )


async def _download(key: str) -> bytes:
    def _get() -> bytes:
        return _client().get_object(Bucket=bucket(), Key=key)["Body"].read()

    return await asyncio.to_thread(_get)


# ---------- rows ----------


async def active_row(session: AsyncSession, name: str) -> AiModel | None:
    return await session.scalar(
        select(AiModel).where(AiModel.name == name, AiModel.active.is_(True))
    )


async def versions(session: AsyncSession, name: str) -> list[AiModel]:
    return list(
        (
            await session.scalars(
                select(AiModel).where(AiModel.name == name).order_by(AiModel.version.desc())
            )
        ).all()
    )


async def next_version(session: AsyncSession, name: str) -> int:
    top = await session.scalar(select(func.max(AiModel.version)).where(AiModel.name == name))
    return int(top or 0) + 1


async def activate(session: AsyncSession, name: str, version: int) -> AiModel:
    row = await session.scalar(
        select(AiModel).where(AiModel.name == name, AiModel.version == version).with_for_update()
    )
    if row is None:
        raise NotFoundError("model version not found", code="model_version_not_found")
    if not row.active:
        # Two steps: the partial unique index allows one active row at any moment.
        await session.execute(
            update(AiModel)
            .where(AiModel.name == name, AiModel.active.is_(True))
            .values(active=False)
        )
        await session.flush()
        row.active = True
        await session.flush()
    return row


# ---------- loaded models ----------


async def load(row: AiModel) -> LoadedModel:
    """The model of this row, from the process cache or the bucket."""
    hit = _cache.get(row.id)
    if hit is not None:
        _cache.move_to_end(row.id)
        return hit
    lock = _load_locks.setdefault(row.id, asyncio.Lock())
    async with lock:
        hit = _cache.get(row.id)
        if hit is None:
            data = await _download(row.storage_key)
            artifact = await asyncio.to_thread(load_artifact, data)
            hit = LoadedModel.from_artifact(row.id, artifact)
            _cache[row.id] = hit
            while len(_cache) > CACHE_SIZE:
                old, _ = _cache.popitem(last=False)
                _load_locks.pop(old, None)
    return hit


def remember(row: AiModel, model: LoadedModel) -> None:
    """Just trained here: no need to download it again."""
    _cache[row.id] = model
    while len(_cache) > CACHE_SIZE:
        _cache.popitem(last=False)


async def active_model(session: AsyncSession, name: str) -> LoadedModel | None:
    row = await active_row(session, name)
    return await load(row) if row is not None else None


def _engine_of(session: AsyncSession) -> _AsyncEngine:
    bind = session.bind
    return bind.engine if isinstance(bind, AsyncConnection) else bind


async def active_or_bootstrap(session: AsyncSession, name: str) -> LoadedModel | None:
    """The active model; if there is none yet, train one from the seed files first
    (setting ai_models_autotrain). None when that isn't possible (retried after 60 s)."""
    model = await active_model(session, name)
    if model is not None:
        return model
    if not await get_setting(session, "ai_models_autotrain"):
        return None
    failed = _bootstrap_failed.get(name)
    if failed is not None and time.monotonic() - failed < BOOTSTRAP_RETRY_SECONDS:
        return None
    from app.services.ai import training

    lock = _bootstrap_locks.setdefault(name, asyncio.Lock())
    async with lock:
        try:
            # Own transaction on the same database: the model exists for everyone at
            # once, whatever the caller's transaction does next.
            async with AsyncSession(_engine_of(session), expire_on_commit=False) as own:
                result = await training.ensure_model(own, name)
                await own.commit()
        except Exception:
            _bootstrap_failed[name] = time.monotonic()
            logger.exception("could not train the %s model on first use", name)
            return None
    _bootstrap_failed.pop(name, None)
    return await load(result.row) if result.row is not None else None


# ---------- claim types the model may suggest ----------


async def claim_type_candidates(
    session: AsyncSession, direction: str | None, reporter_role: str | None
) -> set[str]:
    """Active claim types that fit the direction / reporter role (a deactivated type
    is never suggested, even by a model trained before)."""
    rows = await _active_types(session)
    return {
        code
        for code, type_direction, roles in rows
        if (direction is None or type_direction in (direction, "either"))
        and (reporter_role is None or roles is None or reporter_role in roles)
    }


async def _active_types(session: AsyncSession) -> list[tuple[str, str, list[str] | None]]:
    global _types
    now = time.monotonic()
    if _types is None or now - _types[0] > TYPES_TTL_SECONDS:
        rows = (
            await session.execute(
                select(ClaimType.code, ClaimType.direction, ClaimType.reporter_roles).where(
                    ClaimType.active.is_(True)
                )
            )
        ).all()
        _types = (now, [(c, d, r) for c, d, r in rows])
    return _types[1]


def reset_caches() -> None:
    """Tests: forget loaded models, claim types and first-use failures."""
    global _types
    _cache.clear()
    _load_locks.clear()
    _bootstrap_failed.clear()
    _types = None
