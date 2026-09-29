"""Image embeddings (CLIP through ONNX via fastembed: no PyTorch, ~20 ms per image).

Loaded lazily, once per process (the worker). Disabled with IMAGE_EMBEDDINGS_ENABLED=false.
"""

import threading
from functools import lru_cache

import numpy as np
from PIL import Image as PILImage
from PIL import ImageOps

from app.core.config import get_settings

_lock = threading.Lock()


@lru_cache
def _model():
    from fastembed import ImageEmbedding  # heavy import, only when first needed

    return ImageEmbedding(get_settings().image_embedding_model)


def model_name() -> str:
    return get_settings().image_embedding_model


def enabled() -> bool:
    return get_settings().image_embeddings_enabled


def embed(img: PILImage.Image) -> list[float] | None:
    """Unit-length vector (cosine similarity = dot product), or None if disabled."""
    if not enabled():
        return None
    rgb = ImageOps.exif_transpose(img).convert("RGB")
    with _lock:  # the ONNX session is shared; keep calls serialized and simple
        vector = next(iter(_model().embed([rgb])))
    v = np.asarray(vector, dtype=np.float32)
    norm = float(np.linalg.norm(v))
    return (v / norm).tolist() if norm else v.tolist()
