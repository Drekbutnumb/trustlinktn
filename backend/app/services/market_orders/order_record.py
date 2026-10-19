import asyncio
import hashlib
import logging
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.claims import Claim, ClaimEntry, Evidence, EvidenceKind
from app.models.commerce import Carrier, Order, OrderEvent, OrderLine, OrderStatus
from app.models.community import Media
from app.models.identity import Profile
from app.models.messaging import Conversation, ConversationMessage
from app.models.stores import DeliveryMode, Governorate, StoreDetails
from app.models.users import User
from app.services.orders import money
from app.services.receipts import PdfPage, new_page

KIND = "order_record"
CONVERSATION_KIND = "conversation_record"
CONVERSATION_KIND_FALLBACK = "chat_screenshot"
logger = logging.getLogger(__name__)


def _tunis(value: datetime) -> str:
    return value.astimezone(TUNIS).strftime("%d/%m/%Y %H:%M")


def _new_page() -> tuple[PdfPage, Callable[..., None]]:
    page = new_page()

    def line(text: str, *, size: int = 9, bold: bool = False, height: int = 5) -> None:
        page.font("B" if bold else "", size)
        page.pdf.multi_cell(0, height, page.text(text), new_x="LMARGIN", new_y="NEXT")

    return page, line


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
    page, line = _new_page()
    pdf = page.pdf

    line(f"Commande {order.reference}", size=15, bold=True, height=8)
    line(f"Boutique : {store_name}")
    line(f"Passée sur TrustLinkTN le {_tunis(order.created_at)}")
    line(
        f"Fiche établie par TrustLinkTN le {_tunis(made_at)} à partir des données de la commande.",
        size=8,
    )
    line("Aucun paiement n'a été fait sur TrustLinkTN : le total se règle à la livraison.", size=8)
    pdf.ln(3)

    page.font("B", 9)
    pdf.cell(66, 6, "Article", border="B")
    pdf.cell(10, 6, "Qté", border="B", align="R")
    pdf.cell(26, 6, "Prix", border="B", align="R")
    pdf.cell(26, 6, "Total", border="B", align="R", new_x="LMARGIN", new_y="NEXT")
    page.font("", 9)
    for row in lines:
        detail = ", ".join(f"{v}" for v in (row.options or {}).values())
        pdf.cell(66, 6, page.fit(row.name + (f" ({detail})" if detail else ""), 66))
        pdf.cell(10, 6, str(row.quantity), align="R")
        pdf.cell(26, 6, page.text(money(row.unit_price)), align="R")
        pdf.cell(
            26,
            6,
            page.text(money(row.unit_price * row.quantity)),
            align="R",
            new_x="LMARGIN",
            new_y="NEXT",
        )
    subtotal = order.subtotal if order.subtotal is not None else order.total
    pdf.cell(102, 6, "Sous-total", border="T", align="R")
    pdf.cell(
        26, 6, page.text(money(subtotal)), border="T", align="R", new_x="LMARGIN", new_y="NEXT"
    )
    pdf.cell(102, 6, "Livraison", align="R")
    pdf.cell(
        26, 6, page.text(money(order.fee or Decimal(0))), align="R", new_x="LMARGIN", new_y="NEXT"
    )
    page.font("B", 10)
    pdf.cell(102, 7, "Total à régler à la livraison", align="R")
    pdf.cell(26, 7, page.text(money(order.total)), align="R", new_x="LMARGIN", new_y="NEXT")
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


async def order_steps(session: AsyncSession, order: Order) -> list[tuple[str, datetime]]:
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
    return steps


def render_conversation_record(
    order: Order,
    store_name: str,
    steps: list[tuple[str, datetime]],
    messages: list[tuple[datetime, str, str]],
    *,
    carrier_name: str | None,
    made_at: datetime,
) -> bytes:
    page, line = _new_page()
    pdf = page.pdf
    line(f"Conversation de la commande {order.reference}", size=14, bold=True, height=8)
    line(f"Boutique : {store_name}")
    line(
        f"Fiche établie par TrustLinkTN le {_tunis(made_at)} à partir de la conversation et des "
        "données de la commande.",
        size=8,
    )
    line("Textes tels qu'enregistrés : les numéros de téléphone y sont masqués.", size=8)
    if order.tracking_number or carrier_name or order.delivery_company:
        who = carrier_name or order.delivery_company or "-"
        line(f"Suivi : {who} - {order.tracking_number or '-'}")
    line("Messages", bold=True, height=8)
    for at, who, text in messages:
        line(f"{_tunis(at)}  {who} : {text}")
    line("Étapes de la commande", bold=True, height=8)
    for status_name, at in steps:
        line(f"{_tunis(at)}  {status_name}")
    return bytes(pdf.output())


async def _save_pdf(
    session: AsyncSession,
    s3,
    bucket: str,
    entry: ClaimEntry,
    claimant: User,
    kind: str,
    what: str,
    now: datetime,
    render: Callable[..., bytes],
    *args,
    **kwargs,
) -> Evidence | None:
    evidence_id = uuid.uuid4()
    key = f"evidence/{evidence_id}"
    try:
        pdf = await asyncio.to_thread(render, *args, **kwargs)
        await asyncio.to_thread(
            s3.put_object, Bucket=bucket, Key=key, Body=pdf, ContentType="application/pdf"
        )
    except Exception:
        logger.exception("%s not made", what)
        return None
    evidence = Evidence(
        id=evidence_id,
        uploader_user_id=claimant.id,
        entry_id=entry.id,
        kind_code=kind,
        storage_key=key,
        mime="application/pdf",
        size_bytes=len(pdf),
        sha256=hashlib.sha256(pdf).digest(),
        status="uploaded",
        strength_level=3,
        captured_in_app=True,
        uploaded_at=now,
        processing_status="skipped",
        processed_at=now,
    )
    session.add(evidence)
    await session.flush()
    return evidence


async def conversation_kind(session: AsyncSession) -> str:
    row = await session.get(EvidenceKind, CONVERSATION_KIND)
    return CONVERSATION_KIND if row is not None and row.active else CONVERSATION_KIND_FALLBACK


async def attach_order_record(
    session: AsyncSession, s3, bucket: str, claim: Claim, order: Order, claimant: User
) -> Evidence | None:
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
    steps = await order_steps(session, order)
    profile = await session.get_one(Profile, order.store_profile_id)
    details = await session.get(StoreDetails, order.store_profile_id)
    mode = await session.get(DeliveryMode, order.delivery_mode_code or "")
    place = await session.get(Governorate, order.governorate_code or "")
    carrier = await session.get(Carrier, order.carrier_code or "")
    store_name = (details.name if details else None) or profile.current_handle or profile.url
    messages = await conversation_lines(session, order)
    record = await _save_pdf(
        session,
        s3,
        bucket,
        entry,
        claimant,
        KIND,
        f"order record for order {order.reference}",
        now,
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
    if messages:
        await _save_pdf(
            session,
            s3,
            bucket,
            entry,
            claimant,
            await conversation_kind(session),
            f"conversation record for order {order.reference}",
            now,
            render_conversation_record,
            order,
            store_name,
            steps,
            messages,
            carrier_name=carrier.name if carrier else None,
            made_at=now,
        )
    return record
