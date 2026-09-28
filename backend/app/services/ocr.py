"""OCR behind one interface. Engine picked by OCR_ENGINE.

Plan (project-context 15): PaddleOCR gives exact word boxes; the AI (step 5) labels
which words are names / phones / addresses in Derja, Arabizi, French or English;
we redact the exact OCR boxes; a moderator confirms. "none" until then.
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

from PIL import Image

from app.core.config import get_settings
from app.services.imaging import Box


@dataclass(frozen=True)
class OcrWord:
    id: str
    text: str
    box: Box


class OcrEngine(Protocol):
    def read(self, img: Image.Image) -> list[OcrWord]: ...


class NoOcr:
    def read(self, img: Image.Image) -> list[OcrWord]:
        return []


@lru_cache
def get_ocr_engine() -> OcrEngine:
    engine = get_settings().ocr_engine
    if engine == "none":
        return NoOcr()
    raise RuntimeError(f"unknown OCR engine: {engine}")
