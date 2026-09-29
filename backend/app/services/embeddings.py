"""Image embeddings (CLIP through ONNX via fastembed: no PyTorch, ~20 ms per image).

Loaded lazily, once per process (the worker). Disabled with IMAGE_EMBEDDINGS_ENABLED=false.
The model (~340 MB) is kept in backend/data/models (gitignored; FASTEMBED_CACHE_PATH
overrides), never in the temp folder. Download it once: `uv run python -m
app.services.embeddings`. Optional: if the model can't load (offline, no cache),
embed() returns None and everything else (fingerprint, faces, index) still works.
"""

import logging
import os
import threading
import time
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image as PILImage
from PIL import ImageOps

from app.core.config import get_settings

logger = logging.getLogger(__name__)
_lock = threading.Lock()
DEFAULT_CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "models"
RETRY_AFTER_SECONDS = 600  # after a failed load, don't retry (a download) on every image
_failed_at: float | None = None


def cache_dir() -> str:
    return os.environ.get("FASTEMBED_CACHE_PATH") or str(DEFAULT_CACHE_DIR)


@lru_cache
def _model():
    from fastembed import ImageEmbedding  # heavy import, only when first needed

    return ImageEmbedding(get_settings().image_embedding_model, cache_dir=cache_dir())


def model_name() -> str:
    return get_settings().image_embedding_model


def enabled() -> bool:
    return get_settings().image_embeddings_enabled


def embed(img: PILImage.Image) -> list[float] | None:
    """Unit-length vector (cosine similarity = dot product), or None if disabled or
    the model is unavailable (logged; retried after RETRY_AFTER_SECONDS)."""
    global _failed_at
    if not enabled():
        return None
    if _failed_at is not None and time.monotonic() - _failed_at < RETRY_AFTER_SECONDS:
        return None
    try:
        rgb = ImageOps.exif_transpose(img).convert("RGB")
        with _lock:  # the ONNX session is shared; keep calls serialized and simple
            vector = next(iter(_model().embed([rgb])))
    except Exception as exc:
        _failed_at = time.monotonic()
        logger.warning("image embedding unavailable (similar-photo search off): %r", exc)
        return None
    _failed_at = None
    v = np.asarray(vector, dtype=np.float32)
    norm = float(np.linalg.norm(v))
    return (v / norm).tolist() if norm else v.tolist()


def warm_up() -> bool:
    """Load the model now (worker startup, seed pre-flight). False if unavailable."""
    if not enabled():
        return True
    return embed(PILImage.new("RGB", (32, 32), "white")) is not None


if __name__ == "__main__":  # uv run python -m app.services.embeddings
    logging.basicConfig(level=logging.INFO)
    print(f"model cache: {cache_dir()}")
    print("image model ready" if warm_up() else "image model NOT available (see warning above)")
