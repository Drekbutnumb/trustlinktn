"""The record of a Marché order (build map CLM-6): a PDF made by TrustLinkTN from the order's own
data when a claim is filed from it, attached to the claim's first entry as evidence of kind
`order_record`. It lists what was ordered (lines, options, prices), the delivery fee and the total
given to the courier, how it was to be delivered, the steps with their dates, the tracking number
and the order reference.

It holds no contact data (no phone, no address, no name on the parcel) and never the buyer's answers
about the order; it states nothing the order did not record. The claim still needs its own photo
(`claim_min_photos`): the record is an extra proof, not a replacement.
"""

import asyncio
import hashlib
import logging
import uuid
from datetime import UTC, datetime
from decimal import Decimal

from fpdf import FPDF
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.commerce import Carrier, Order, OrderEvent, OrderLine, OrderStatus
from app.models.community import Media
from app.models.identity import Profile
from app.models.messaging import Conversation, ConversationMessage
from app.models.stores import DeliveryMode, Governorate, StoreDetails
from app.models.users import User
from app.services.orders import money
from app.services.receipts import _latin

KIND = "order_record"
logger = logging.getLogger(__name__)


def _tunis(value: datetime) -> str:
    return value.astimezone(TUNIS).strftime("%d/%m/%Y %H:%M")


def render_order_record(
    order: Order,
    store_name: str,
    lines: list[OrderLine],
    steps: list[tuple[str, datetime]],
    *,
    mode_name: str | None,
    governorate_name: str | None,
    carrier_name: str | None,
    made_at: datetime,
    messages: list[tuple[datetime, str, str]] | None = None,
) -> bytes:
    """The PDF (A5, the standard font: French and accents; Arabic names show as "?" for now, the
    final-touches list has the Arabic font). `messages`: the order's conversation, (time, who,
    text) as saved (numbers masked, a photo named, not embedded)."""
    pdf = FPDF(format=(148, 210))
    pdf.set_auto_page_break(auto=True, margin=12)
    pdf.add_page()

    def line(text: str, *, size: int = 9, bold: bool = False, height: int = 5) -> None:
        pdf.set_font("Helvetica", "B" if bold else "", size)
        pdf.multi_cell(0, height, _latin(text), new_x="LMARGIN", new_y="NEXT")

    line(f"Commande {order.reference}", size=15, bold=True, height=8)
    line(f"Boutique : {store_name}")
    line(f"Passée sur TrustLinkTN le {_tunis(order.created_at)}")
    line(
        f"Fiche établie par TrustLinkTN le {_tunis(made_at)} à partir des données de la commande.",
        size=8,
    )
    line("Aucun paiement n'a été fait sur TrustLinkTN : le total se règle à la livraison.", size=8)
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 9)
    pdf.cell(66, 6, "Article", border="B")
    pdf.cell(10, 6, "Qté", border="B", align="R")
    pdf.cell(26, 6, "Prix", border="B", align="R")
    pdf.cell(26, 6, "Total", border="B", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 9)
    for row in lines:
        detail = ", ".join(f"{v}" for v in (row.options or {}).values())
        pdf.cell(66, 6, _latin((row.name + (f" ({detail})" if detail else ""))[:42]))
        pdf.cell(10, 6, str(row.quantity), align="R")
        pdf.cell(26, 6, _latin(money(row.unit_price)), align="R")
        pdf.cell(
            26,
            6,
            _latin(money(row.unit_price * row.quantity)),
            align="R",
            new_x="LMARGIN",
            new_y="NEXT",
        )
    subtotal = order.subtotal if order.subtotal is not None else order.total
    pdf.cell(102, 6, "Sous-total", border="T", align="R")
    pdf.cell(26, 6, _latin(money(subtotal)), border="T", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(102, 6, "Livraison", align="R")
    pdf.cell(
        26, 6, _latin(money(order.fee or Decimal(0))), align="R", new_x="LMARGIN", new_y="NEXT"
    )
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(102, 7, "Total à régler à la livraison", align="R")
    pdf.cell(26, 7, _latin(money(order.total)), align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)

    how = " - ".join(x for x in (mode_name, governorate_name) if x)
    if how:
        line(f"Livraison : {how}")
    if order.expected_on:
        line(f"Jour prévu : {order.expected_on:%d/%m/%Y}")
    if order.tracking_number or carrier_name or order.delivery_company:
        who = carrier_name or order.delivery_company or "-"
        line(f"Suivi : {who} - {order.tracking_number or '-'}")
    pdf.ln(2)

    line("Étapes", bold=True)
    for status_name, at in steps:
        line(f"{_tunis(at)}  {status_name}")
    if messages:
        pdf.ln(2)
        line("Messages de la commande", bold=True)
        line("Textes tels qu'enregistrés : les numéros de téléphone y sont masqués.", size=8)
        for at, who, text in messages:
            line(f"{_tunis(at)}  {who} : {text}")
    return bytes(pdf.output())


async def conversation_lines(
    session: AsyncSession, order: Order
) -> list[tuple[datetime, str, str]]:
    """The messages of the order's conversation for the record: (time, who, text). A message a
    moderator removed shows as removed; a photo is named by its file, not embedded."""
    rows = await session.execute(
        select(ConversationMessage, Media.id)
        .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
        .outerjoin(Media, Media.id == ConversationMessage.media_id)
        .where(Conversation.order_id == order.id)
        .order_by(ConversationMessage.created_at, ConversationMessage.id)
    )
    out = []
    for message, media_id in rows.all():
        who = "Acheteur" if message.side == "buyer" else "Boutique"
        if message.removed_at is not None:
            text = "(retiré par un modérateur)"
        else:
            parts = [message.body] if message.body else []
            if media_id is not None:
                parts.append(f"[photo : {media_id}.jpg]")
            text = " ".join(parts)
        out.append((message.created_at, who, text))
    return out


async def attach_order_record(
    session: AsyncSession, s3, bucket: str, claim: Claim, order: Order, claimant: User
) -> Evidence | None:
    """Makes the record and attaches it to the claim's first entry. Only for a Marché order the
    claimant bought, in a claim about the store; anything else: nothing (None)."""
    is_buyer = order.buyer_user_id == claimant.id or (
        order.buyer_identifier_id == claimant.phone_identifier_id
    )
    if order.source != "market" or not is_buyer or claim.direction != "buyer_to_seller":
        return None
    entry = await session.scalar(
        select(ClaimEntry)
        .where(ClaimEntry.claim_id == claim.id, ClaimEntry.entry_type == "opening")
        .order_by(ClaimEntry.created_at)
        .limit(1)
    )
    if entry is None:
        return None
    await session.refresh(order)
    now = datetime.now(UTC)
    lines = list(
        await session.scalars(
            select(OrderLine).where(OrderLine.order_id == order.id).order_by(OrderLine.id)
        )
    )
    names = {s.code: s.name_fr for s in await session.scalars(select(OrderStatus))}
    steps: list[tuple[str, datetime]] = []
    previous = None
    for e in await session.scalars(
        select(OrderEvent)
        .where(OrderEvent.order_id == order.id)
        .order_by(OrderEvent.created_at, OrderEvent.id)
    ):
        if e.status != previous:
            steps.append((names.get(e.status, e.status), e.created_at))
        previous = e.status
    profile = await session.get_one(Profile, order.store_profile_id)
    details = await session.get(StoreDetails, order.store_profile_id)
    mode = await session.get(DeliveryMode, order.delivery_mode_code or "")
    place = await session.get(Governorate, order.governorate_code or "")
    carrier = await session.get(Carrier, order.carrier_code or "")
    store_name = (details.name if details else None) or profile.current_handle or profile.url
    messages = await conversation_lines(session, order)
    evidence_id = uuid.uuid4()
    key = f"evidence/{evidence_id}"
    try:
        pdf = await asyncio.to_thread(
            render_order_record,
            order,
            store_name,
            lines,
            steps,
            mode_name=mode.name_fr if mode else None,
            governorate_name=place.name_fr if place else None,
            carrier_name=carrier.name if carrier else None,
            made_at=now,
            messages=messages,
        )
        await asyncio.to_thread(
            s3.put_object, Bucket=bucket, Key=key, Body=pdf, ContentType="application/pdf"
        )
    except Exception:
        # The claim is what matters: without the record it still stands (it has its own photo).
        logger.exception("order record not made for order %s", order.reference)
        return None
    evidence = Evidence(
        id=evidence_id,
        uploader_user_id=claimant.id,
        entry_id=entry.id,
        kind_code=KIND,
        storage_key=key,
        mime="application/pdf",
        size_bytes=len(pdf),
        sha256=hashlib.sha256(pdf).digest(),
        status="uploaded",
        strength_level=3,  # made by the server from the order's own records
        captured_in_app=True,
        uploaded_at=now,
        processing_status="skipped",  # a PDF of ours: nothing to read, no face to find
        processed_at=now,
    )
    session.add(evidence)
    await session.flush()
    return evidence
