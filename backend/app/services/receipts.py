"""Order receipts: PDF with a QR code that opens a public verification page.

A receipt number can be checked publicly (store, date, total), so a printed or
photographed receipt is verifiable proof for ratings and claims, and can't be faked
by editing the PDF.

Uses the standard PDF font (Latin-1: French and accents fine). Arabic item names are
replaced by "?" for now (Arabic font: final-touches list).
"""

import io
import secrets
from datetime import UTC, datetime
from decimal import Decimal

import qrcode
from fpdf import FPDF

from app.core.config import get_settings
from app.models.commerce import Order
from app.models.identity import Profile
from app.services.orders import PAYMENT_FR, money

_CODE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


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
    pdf = FPDF(format=(148, 210))  # A5 in mm
    pdf.set_auto_page_break(auto=True, margin=12)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(
        0,
        9,
        _latin(f"@{store.current_handle or store.platform_code}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_font("Helvetica", "", 9)
    badge = " - store owner verified on TrustLinkTN" if owner_verified else ""
    pdf.cell(
        0,
        5,
        _latin(f"{store.platform_code.capitalize()}{badge}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(3)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(0, 6, _latin(f"Reçu {number}"), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 9)
    pdf.cell(
        0,
        5,
        _latin(f"Commande {order.reference} - {issued:%d/%m/%Y}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 9)
    pdf.cell(78, 6, "Article", border="B")
    pdf.cell(12, 6, "Qté", border="B", align="R")
    pdf.cell(38, 6, "Prix", border="B", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 9)
    for item in order.items:
        detail = " ".join(filter(None, [item.get("size"), item.get("color")]))
        name = item["name"] + (f" ({detail})" if detail else "")
        pdf.cell(78, 6, _latin(name[:48]))
        pdf.cell(12, 6, str(item["qty"]), align="R")
        pdf.cell(
            38,
            6,
            _latin(money(Decimal(item["unit_price"]) * item["qty"])),
            align="R",
            new_x="LMARGIN",
            new_y="NEXT",
        )
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(90, 8, "Total", border="T")
    pdf.cell(
        38, 8, _latin(money(order.total)), border="T", align="R", new_x="LMARGIN", new_y="NEXT"
    )
    pdf.set_font("Helvetica", "", 9)
    pdf.cell(
        0,
        5,
        _latin(
            f"Paiement : {payment or PAYMENT_FR.get(order.payment_method, order.payment_method)}"
        ),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    if order.delivery_company or order.tracking_number:
        pdf.cell(
            0,
            5,
            _latin(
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
    pdf.set_font("Helvetica", "", 8)
    pdf.multi_cell(
        0,
        4,
        _latin(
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
