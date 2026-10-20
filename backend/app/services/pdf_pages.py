import io
import uuid
from dataclasses import dataclass
from typing import Any

import pypdfium2 as pdfium
from PIL import Image

from app.models.claims import Evidence

PDF_MIME = "application/pdf"
PDF_VERSION = "pdf@v1"
PAGES_PREFIX = "pdf-pages"
MADE_HERE_PREFIX = "evidence/"
MAX_SCALE = 3.0


@dataclass
class Page:
    index: int
    image: Image.Image
    png: bytes

    @property
    def width(self) -> int:
        return self.image.width

    @property
    def height(self) -> int:
        return self.image.height


@dataclass
class Rendered:
    total: int
    pages: list[Page]

    @property
    def truncated(self) -> bool:
        return self.total > len(self.pages)


def render(data: bytes, max_pages: int, max_side: int) -> Rendered:
    pdf = pdfium.PdfDocument(data)
    try:
        total = len(pdf)
        pages: list[Page] = []
        for index in range(min(total, max(1, max_pages))):
            page = pdf[index]
            try:
                width, height = page.get_size()
                scale = min(max_side / max(width, height, 1.0), MAX_SCALE)
                img = page.render(scale=scale).to_pil().convert("RGB")
            finally:
                page.close()
            buf = io.BytesIO()
            img.save(buf, format="PNG", optimize=True)
            pages.append(Page(index, img, buf.getvalue()))
        return Rendered(total, pages)
    finally:
        pdf.close()


def page_key(evidence_id: uuid.UUID | str, index: int) -> str:
    return f"{PAGES_PREFIX}/{evidence_id}/{index}.png"


def facts_of(ev: Evidence) -> dict[str, Any] | None:
    found = (ev.extracted_fields or {}).get("pdf")
    return found if isinstance(found, dict) else None


def rendered(ev: Evidence) -> list[dict[str, Any]]:
    facts = facts_of(ev) or {}
    return [p for p in facts.get("rendered") or [] if isinstance(p, dict) and p.get("key")]


def is_pdf(ev: Evidence) -> bool:
    return ev.mime == PDF_MIME


def made_here(ev: Evidence) -> bool:
    return bool(ev.captured_in_app) and ev.storage_key.startswith(MADE_HERE_PREFIX)


def pages_only(ev: Evidence) -> bool:
    return is_pdf(ev) and not made_here(ev)


def facts(ev_id: uuid.UUID, result: Rendered) -> dict[str, Any]:
    return {
        "version": PDF_VERSION,
        "pages": result.total,
        "truncated": result.truncated,
        "rendered": [
            {
                "index": p.index,
                "key": page_key(ev_id, p.index),
                "width": p.width,
                "height": p.height,
            }
            for p in result.pages
        ],
    }
