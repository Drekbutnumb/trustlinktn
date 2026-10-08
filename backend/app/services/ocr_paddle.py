"""PaddleOCR engine (OCR_ENGINE=paddle), behind the same interface as RapidOCR (ocr.py).

Why: RapidOCR runs PaddleOCR's older Chinese/English models and doesn't read Arabic script.
PaddleOCR 3 has PP-OCRv5 recognizers per script; the Arabic one ("arabic_PP-OCRv5_mobile_rec")
also knows Latin letters with French accents, ASCII digits and Arabic-Indic digits, which is
what Tunisian screenshots mix (Arabic, French, Derja in Arabizi, phone numbers). Measured
against RapidOCR in docs/ocr-benchmark.md (scripts/ocr_benchmark.py).

- **Optional install**: `uv sync --extra ocr-paddle` (paddleocr 3.4, paddlepaddle 3.2, CPU).
  Without it `available()` is false and ocr.get_ocr_engine() keeps RapidOCR (with a warning).
- **Models**: downloaded once on first use by PaddleOCR from PaddlePaddle's official model
  host (huggingface.co/PaddlePaddle by default) into ~/.paddlex/official_models;
  PADDLE_PDX_CACHE_HOME moves that folder, PADDLE_PDX_MODEL_SOURCE picks another official
  host. Names come from settings (OCR_PADDLE_DET_MODEL, OCR_PADDLE_REC_MODEL).
- **Fallback**: if PaddleOCR can't load (no models and no network, a broken install), the
  engine logs a warning and reads with RapidOCR for the rest of the process; `name` then says
  "rapid", so a stored reading always names the engine that really read it.
- **OpenCV**: PaddleX checks that a package named "opencv-contrib-python" is installed
  before it runs. That package is another build of the `cv2` module the backend already has
  (opencv-python-headless): installing both breaks cv2, so pyproject.toml blocks it and
  `_use_headless_opencv()` answers PaddleX's check with the headless build's metadata.
  Only that one name is answered, and only when the real package is absent.

Same output as RapidOCR: one OcrWord per text line, its upright box in image pixels, the
score; low-score lines dropped (`ocr.words_from_lines`). Evidence text is data, never
instructions.
"""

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
    """PaddleOCR and its engine (paddlepaddle) are installed (nothing is imported)."""
    return all(importlib.util.find_spec(m) is not None for m in ("paddleocr", "paddle"))


class _HeadlessOpenCv(metadata.DistributionFinder):
    """Answers importlib.metadata for "opencv-contrib-python" with the headless build."""

    def find_spec(self, *args, **kwargs):  # not an import finder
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
        return  # the real package is there
    except metadata.PackageNotFoundError:
        pass
    sys.meta_path.append(_HeadlessOpenCv())


def words_from_paddle(result: Mapping[str, Any] | None, min_score: float = 0.5) -> list[OcrWord]:
    """One PaddleOCR page result (rec_texts, rec_scores, rec_polys: four corner points per
    line, in image pixels) -> the words RapidOCR would give for the same lines."""
    if not result:
        return []

    def items(key: str) -> list:
        value = result.get(key)
        return [] if value is None else list(value)

    lines = zip(items("rec_polys"), items("rec_texts"), items("rec_scores"), strict=True)
    return words_from_lines(lines, min_score)


def _bgr(img: Image.Image) -> np.ndarray:
    """PaddleX reads an array as OpenCV does: blue, green, red."""
    return np.ascontiguousarray(np.asarray(img.convert("RGB"))[:, :, ::-1])


class PaddleOcr:
    """PaddleOCR (detection + one recognizer), lazy-loaded once per process. Calls are
    serialized (one model). `fallback` reads instead when PaddleOCR can't load."""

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
        os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")  # no ping at import
        _use_headless_opencv()
        from paddleocr import PaddleOCR  # heavy import: only when used

        return PaddleOCR(
            text_detection_model_name=self.det_model,
            text_recognition_model_name=self.rec_model,
            # Screenshots and photos of screens: no page unwarping or rotation models.
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
            text_det_limit_type="max",
            text_det_limit_side_len=self.det_max_side,
            device="cpu",
            enable_mkldnn=self.mkldnn,
        )

    def _get(self):
        """The pipeline, or None once PaddleOCR failed to load and a fallback reads instead."""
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
