"""Order receipts: PDF with a QR code that opens a public verification page.

A receipt number can be checked publicly (store, date, total), so a printed or
photographed receipt is verifiable proof for ratings and claims, and can't be faked
by editing the PDF.

The labels are French (a receipt has no language yet). Every text that comes from people (the
store's handle, product names and options, the payment wording, the delivery company, the tracking
number) prints in its own script: Noto Sans for Latin, Noto Naskh Arabic as its fallback, shaped
by HarfBuzz (Arabic letters join and run right to left inside a line, so one line can mix French
and Arabic). The fonts are listed in `app/assets/fonts/fonts.json`. When a font file or the shaping
package (uharfbuzz) is missing, the receipt uses the standard PDF font as before (Latin-1: other
characters print as "?"), with a logged warning, so a receipt is always issued.
"""

import importlib
import io
import json
import logging
import secrets
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Any

import qrcode
from fpdf import FPDF

from app.core.config import get_settings
from app.models.commerce import Order
from app.models.identity import Profile
from app.services.orders import PAYMENT_FR, money

_CODE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

FONTS_DIR = Path(__file__).resolve().parents[1] / "assets" / "fonts"
FONTS_MANIFEST = "fonts.json"
STANDARD_FONT = "Helvetica"  # Latin-1 only: the fallback when the fonts can't be used
_STYLES = {"regular": "", "bold": "B"}
logger = logging.getLogger(__name__)


def new_receipt_number(now: datetime) -> str:
    return f"R-{now:%Y%m}-" + "".join(secrets.choice(_CODE) for _ in range(6))


def verify_url(number: str) -> str:
    return f"{get_settings().public_base_url}/r/{number}"


def _latin(text: str) -> str:
    return text.encode("latin-1", "replace").decode("latin-1")


def qr_png(data: str) -> bytes:
    img = qrcode.make(data, box_size=6, border=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


# ---------- fonts ----------


@dataclass(frozen=True)
class FontFace:
    family: str
    style: str  # "" regular, "B" bold
    path: Path
    variations: dict[str, float] | None = None  # the axes of a variable font


def _faces(fonts_dir: Path, manifest: dict[str, Any]) -> Iterator[FontFace]:
    for entry in manifest["chain"]:
        for key, style in _STYLES.items():
            spec = entry[key]
            if isinstance(spec, str):
                spec = {"file": spec}
            yield FontFace(entry["family"], style, fonts_dir / spec["file"], spec.get("variations"))


def _shaping_available() -> bool:
    try:
        importlib.import_module("uharfbuzz")
    except ImportError:
        return False
    return True


@lru_cache
def font_chain(fonts_dir: Path) -> tuple[FontFace, ...] | None:
    """The fonts listed in the folder's `fonts.json`, the main family first, then its fallbacks in
    order. None (warned once per folder) when the list, a font file or the shaping package is
    missing: the receipt then uses the standard font."""
    if not _shaping_available():
        logger.warning("receipts: uharfbuzz is missing, receipts use the standard font (no Arabic)")
        return None
    try:
        manifest = json.loads((fonts_dir / FONTS_MANIFEST).read_text(encoding="utf-8"))
        faces = tuple(_faces(fonts_dir, manifest))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        logger.warning(
            "receipts: no usable %s in %s (%r), standard font", FONTS_MANIFEST, fonts_dir, exc
        )
        return None
    missing = [face.path.name for face in faces if not face.path.is_file()]
    if not faces or missing:
        logger.warning(
            "receipts: font files missing in %s (%s), standard font (no Arabic)",
            fonts_dir,
            ", ".join(missing) or "empty list",
        )
        return None
    return faces


@dataclass
class PdfPage:
    """A blank A5 page and how to write people's text on it: with the Unicode fonts (`family`
    set) or with the standard font (`family` None, text made Latin-1)."""

    pdf: FPDF
    family: str | None

    def font(self, style: str, size: float) -> None:
        self.pdf.set_font(self.family or STANDARD_FONT, style, size)

    def text(self, value: str) -> str:
        return value if self.family else _latin(value)

    def fit(self, value: str, width: float) -> str:
        """`value` cut at its end, with an ellipsis, to fit a cell `width` wide (current font)."""
        value = self.text(value)
        room = width - 2 * self.pdf.c_margin
        if self.pdf.get_string_width(value) <= room:
            return value
        mark = "…" if self.family else "..."
        fits, too_long = 0, len(value)  # the longest prefix that fits is in [fits, too_long)
        while too_long - fits > 1:
            mid = (fits + too_long) // 2
            if self.pdf.get_string_width(value[:mid] + mark) <= room:
                fits = mid
            else:
                too_long = mid
        return value[:fits].rstrip() + mark


def _blank() -> FPDF:
    pdf = FPDF(format=(148, 210))  # A5 in mm
    pdf.set_auto_page_break(auto=True, margin=12)
    return pdf


def new_page() -> PdfPage:
    """A5 page with the fonts of `fonts.json` (falls back to the standard font, see module doc)."""
    chain = font_chain(FONTS_DIR)
    if chain:
        pdf = _blank()
        try:
            for face in chain:
                pdf.add_font(face.family, face.style, str(face.path), variations=face.variations)
            main = chain[0].family
            fallbacks = [f for f in dict.fromkeys(face.family for face in chain) if f != main]
            if fallbacks:
                pdf.set_fallback_fonts(fallbacks, exact_match=False)
            pdf.set_text_shaping(True)
        except Exception:  # a broken font file must never stop a receipt
            logger.warning(
                "receipts: the fonts in %s did not load, standard font", FONTS_DIR, exc_info=True
            )
        else:
            pdf.add_page()
            return PdfPage(pdf, main)
    pdf = _blank()
    pdf.add_page()
    return PdfPage(pdf, None)


# ---------- the receipt ----------


def render_receipt(
    order: Order,
    store: Profile,
    number: str,
    issued: datetime,
    payment: str | None = None,
    owner_verified: bool = True,
) -> bytes:
    """`payment`: the payment method's wording (orders.payment_label).
    `owner_verified`: the store's ownership is valid now (else the badge line is left out)."""
    page = new_page()
    pdf, text = page.pdf, page.text
    page.font("B", 16)
    pdf.cell(
        0,
        9,
        text(f"@{store.current_handle or store.platform_code}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    page.font("", 9)
    badge = " - store owner verified on TrustLinkTN" if owner_verified else ""
    pdf.cell(
        0,
        5,
        text(f"{store.platform_code.capitalize()}{badge}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(3)
    page.font("B", 11)
    pdf.cell(0, 6, text(f"Reçu {number}"), new_x="LMARGIN", new_y="NEXT")
    page.font("", 9)
    pdf.cell(
        0,
        5,
        text(f"Commande {order.reference} - {issued:%d/%m/%Y}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(3)

    page.font("B", 9)
    pdf.cell(78, 6, "Article", border="B")
    pdf.cell(12, 6, "Qté", border="B", align="R")
    pdf.cell(38, 6, "Prix", border="B", align="R", new_x="LMARGIN", new_y="NEXT")
    page.font("", 9)
    for item in order.items:
        detail = " ".join(filter(None, [item.get("size"), item.get("color")]))
        name = item["name"] + (f" ({detail})" if detail else "")
        pdf.cell(78, 6, page.fit(name, 78))
        pdf.cell(12, 6, str(item["qty"]), align="R")
        pdf.cell(
            38,
            6,
            text(money(Decimal(item["unit_price"]) * item["qty"])),
            align="R",
            new_x="LMARGIN",
            new_y="NEXT",
        )
    page.font("B", 10)
    pdf.cell(90, 8, "Total", border="T")
    pdf.cell(38, 8, text(money(order.total)), border="T", align="R", new_x="LMARGIN", new_y="NEXT")
    page.font("", 9)
    pdf.cell(
        0,
        5,
        text(f"Paiement : {payment or PAYMENT_FR.get(order.payment_method, order.payment_method)}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    if order.delivery_company or order.tracking_number:
        pdf.cell(
            0,
            5,
            text(
                f"Livraison : {order.delivery_company or '-'} - suivi "
                f"{order.tracking_number or '-'}"
            ),
            new_x="LMARGIN",
            new_y="NEXT",
        )

    pdf.ln(4)
    y = pdf.get_y()
    pdf.image(io.BytesIO(qr_png(verify_url(number))), x=pdf.l_margin, y=y, w=30)
    pdf.set_xy(pdf.l_margin + 34, y + 6)
    page.font("", 8)
    pdf.multi_cell(
        0,
        4,
        text(
            "Scannez pour vérifier ce reçu sur TrustLinkTN (magasin, date, montant).\n"
            f"{verify_url(number)}"
        ),
    )
    return bytes(pdf.output())


def issue(order: Order) -> tuple[str, datetime]:
    """Number + date for a new receipt (an order keeps the same receipt)."""
    if order.receipt_number and order.receipt_issued_at:
        return order.receipt_number, order.receipt_issued_at
    now = datetime.now(UTC)
    return new_receipt_number(now), now
