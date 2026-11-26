import numpy as np
from PIL import Image

from app.models.images import EMBEDDING_DIM

THUMB = 16


class FakeClip:
    def embed(self, images):
        for img in images:
            small = img.convert("L").resize((THUMB, THUMB), Image.Resampling.BILINEAR)
            values = np.asarray(small, dtype=np.float32).ravel() / 255.0 - 0.5
            yield np.resize(values, EMBEDDING_DIM)


def fake_clip_model():
    return FAKE_CLIP


def no_words(self, img):
    return []


def no_faces(*args, **kwargs):
    return []


FAKE_CLIP = FakeClip()


def no_product_check(*args, **kwargs):
    return None


def install(monkeypatch) -> None:
    from app.services import embeddings, faces, ocr, product_photo

    monkeypatch.setattr(product_photo, "product_share", no_product_check)

    monkeypatch.setattr(embeddings, "_model", fake_clip_model)
    monkeypatch.setattr(ocr.RapidOcr, "read", no_words)
    monkeypatch.setattr(faces, "_detect_yunet", no_faces)
    monkeypatch.setattr(faces, "_detect_haar", no_faces)
