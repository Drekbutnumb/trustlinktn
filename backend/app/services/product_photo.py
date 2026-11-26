import logging
import threading
from functools import lru_cache
from typing import Any

import numpy as np
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.claims import Evidence
from app.services import embeddings
from app.services.settings import get_setting

logger = logging.getLogger(__name__)
TEXT_MODEL = "Qdrant/clip-ViT-B-32-text"
LOGIT_SCALE = 100.0
_lock = threading.Lock()


@lru_cache
def _text_model():
    from fastembed import TextEmbedding

    return TextEmbedding(
        TEXT_MODEL,
        cache_dir=embeddings.cache_dir(),
        threads=get_settings().model_threads or None,
    )


@lru_cache(maxsize=8)
def _prompt_vectors(prompts: tuple[str, ...]) -> np.ndarray:
    with _lock:
        vectors = np.array(list(_text_model().embed(list(prompts))), dtype=np.float32)
    return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)


def product_share(
    vector: list[float] | None, product: tuple[str, ...], other: tuple[str, ...]
) -> float | None:
    if vector is None or not product or not other:
        return None
    try:
        prompts = _prompt_vectors(product + other)
    except Exception as exc:
        logger.warning("product photo check unavailable: %r", exc)
        return None
    v = np.asarray(vector, dtype=np.float32)
    norm = float(np.linalg.norm(v))
    if not norm:
        return None
    logits = LOGIT_SCALE * (prompts @ (v / norm))
    weights = np.exp(logits - logits.max())
    weights /= weights.sum()
    return round(float(weights[: len(product)].sum()), 4)


async def check(session: AsyncSession, ev: Evidence, vector: list[float] | None) -> None:
    if not await get_setting(session, "product_photo_check_enabled"):
        return
    if ev.kind_code not in await get_setting(session, "product_photo_kinds"):
        return
    prompts = await get_setting(session, "product_photo_prompts")
    share = product_share(
        vector, tuple(prompts.get("product", [])), tuple(prompts.get("other", []))
    )
    if share is None:
        return
    ev.extracted_fields = {
        **(ev.extracted_fields or {}),
        "product": {"share": share, "model": f"{embeddings.model_name()}+{TEXT_MODEL}"},
    }


def share_of(ev: Evidence) -> float | None:
    found: Any = (ev.extracted_fields or {}).get("product")
    share = found.get("share") if isinstance(found, dict) else None
    return float(share) if isinstance(share, int | float) else None


async def shows_no_product(session: AsyncSession, ev: Evidence) -> bool:
    if ev.kind_code not in await get_setting(session, "product_photo_kinds"):
        return False
    share = share_of(ev)
    return share is not None and share < float(await get_setting(session, "product_photo_min"))
