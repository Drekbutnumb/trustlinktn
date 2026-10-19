import importlib.metadata as metadata
import importlib.util
import logging
import os
import re
import sys
import threading
from collections.abc import Mapping
from typing import Any

import numpy as np
from PIL import Image

from app.services.ocr import OcrEngine, OcrWord, words_from_lines

logger = logging.getLogger(__name__)

NAME = "paddle"
_CONTRIB = "opencv-contrib-python"
_HEADLESS = "opencv-python-headless"


def available() -> bool:
    return all(importlib.util.find_spec(m) is not None for m in ("paddleocr", "paddle"))


class _HeadlessOpenCv(metadata.DistributionFinder):
    def find_spec(self, *args, **kwargs):
        return None

    def find_distributions(self, context=None):
        name = getattr(context, "name", None)
        if name and re.sub(r"[-_.]+", "-", name).lower() == _CONTRIB:
            try:
                return iter([metadata.distribution(_HEADLESS)])
            except metadata.PackageNotFoundError:
                pass
        return iter(())


def _use_headless_opencv() -> None:
    if any(isinstance(f, _HeadlessOpenCv) for f in sys.meta_path):
        return
    try:
        metadata.distribution(_CONTRIB)
        return
    except metadata.PackageNotFoundError:
        pass
    sys.meta_path.append(_HeadlessOpenCv())


def words_from_paddle(result: Mapping[str, Any] | None, min_score: float = 0.5) -> list[OcrWord]:
    if not result:
        return []

    def items(key: str) -> list:
        value = result.get(key)
        return [] if value is None else list(value)

    lines = zip(items("rec_polys"), items("rec_texts"), items("rec_scores"), strict=True)
    return words_from_lines(lines, min_score)


def _bgr(img: Image.Image) -> np.ndarray:
    return np.ascontiguousarray(np.asarray(img.convert("RGB"))[:, :, ::-1])


class PaddleOcr:
    def __init__(
        self,
        det_model: str = "PP-OCRv5_mobile_det",
        rec_model: str = "arabic_PP-OCRv5_mobile_rec",
        det_max_side: int = 2000,
        mkldnn: bool = True,
        min_score: float = 0.5,
        fallback: OcrEngine | None = None,
    ):
        self.det_model = det_model
        self.rec_model = rec_model
        self.det_max_side = det_max_side
        self.mkldnn = mkldnn
        self.min_score = min_score
        self.fallback = fallback
        self._pipeline = None
        self._fallen_back: OcrEngine | None = None
        self._lock = threading.Lock()

    @property
    def name(self) -> str:
        return self._fallen_back.name if self._fallen_back is not None else NAME

    def _create(self):
        os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
        _use_headless_opencv()
        from paddleocr import PaddleOCR

        return PaddleOCR(
            text_detection_model_name=self.det_model,
            text_recognition_model_name=self.rec_model,
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
            text_det_limit_type="max",
            text_det_limit_side_len=self.det_max_side,
            device="cpu",
            enable_mkldnn=self.mkldnn,
        )

    def _get(self):
        if self._pipeline is None and self._fallen_back is None:
            try:
                self._pipeline = self._create()
            except Exception:
                if self.fallback is None:
                    raise
                logger.warning(
                    "PaddleOCR could not load (models %s + %s): reading with %s instead",
                    self.det_model,
                    self.rec_model,
                    self.fallback.name,
                    exc_info=True,
                )
                self._fallen_back = self.fallback
        return self._pipeline

    def read(self, img: Image.Image) -> list[OcrWord]:
        with self._lock:
            pipeline = self._get()
            if pipeline is not None:
                results = pipeline.predict(_bgr(img))
                return words_from_paddle(results[0] if results else None, self.min_score)
        assert self._fallen_back is not None
        return self._fallen_back.read(img)
