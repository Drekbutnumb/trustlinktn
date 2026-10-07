"""Reference data for the apps: everything a form needs, read from the lookup tables.

Public, no sign-in. The web/mobile apps build the claim form, the delivery report, the
evidence upload and the order book from this (never from hardcoded lists), so an admin
adding a claim type, carrier or payment method shows up without a new app release.
"""

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select

from app.api.deps import DbSession
from app.api.v1.my_store_schemas import Labels
from app.models.claims import ClaimOutcome, ClaimType, EvidenceKind
from app.models.commerce import Carrier, OrderChannel, PaymentMethod
from app.models.identity import Platform
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1", tags=["reference"])

# Settings the forms show or enforce client-side (the API enforces them anyway).
FORM_LIMITS = (
    "evidence_max_image_mb",
    "evidence_max_video_mb",
    "evidence_max_pdf_mb",
    "claim_min_photos",
    "thread_max_rounds_per_side",
    "thread_turn_window_days",
    "default_response_window_days",
    "appeal_window_days",
)


class ClaimTypeRef(BaseModel):
    code: str
    description: str
    # buyer_to_seller | seller_to_buyer | either | to_delivery
    direction: str
    # At least one evidence kind from EVERY group is required.
    required_evidence: list[list[str]]
    # Delivery reports: who may file it ("buyer", "store"); null = anyone.
    reporter_roles: list[str] | None
    response_window_days: int


class CodeDescription(BaseModel):
    code: str
    description: str


class CodeName(BaseModel):
    code: str
    name: str


class CarrierRef(CodeName):
    website: str | None


class OutcomeRef(CodeDescription):
    category: str
    set_by: str
    applies_to: str


class PaymentMethodRef(BaseModel):
    code: str
    label: str


class OrderChannelRef(BaseModel):
    """Where an order of the order book was taken (Facebook, Instagram, the phone...)."""

    code: str
    name: Labels


class ReferenceOut(BaseModel):
    claim_types: list[ClaimTypeRef]
    evidence_kinds: list[CodeDescription]
    platforms: list[CodeName]
    carriers: list[CarrierRef]
    claim_outcomes: list[OutcomeRef]
    payment_methods: list[PaymentMethodRef]
    order_channels: list[OrderChannelRef]
    # Words the claim form hints against ("describe what happened, not the person").
    label_words: list[str]
    limits: dict[str, int | float]


@router.get("/reference", response_model=ReferenceOut, summary="Form reference data")
async def get_reference(session: DbSession) -> ReferenceOut:
    """Anyone, no sign-in. Active claim types (with required evidence), evidence kinds,
    platforms, delivery companies, claim outcomes, payment methods, order channels (where an
    order of the order book was taken), label words and form limits. Build forms from this, never
    from hardcoded lists."""
    types = await session.scalars(
        select(ClaimType).where(ClaimType.active).order_by(ClaimType.code)
    )
    kinds = await session.scalars(
        select(EvidenceKind).where(EvidenceKind.active).order_by(EvidenceKind.code)
    )
    platforms = await session.scalars(
        select(Platform).where(Platform.active).order_by(Platform.code)
    )
    carriers = await session.scalars(select(Carrier).where(Carrier.active).order_by(Carrier.name))
    outcomes = await session.scalars(
        select(ClaimOutcome).where(ClaimOutcome.active).order_by(ClaimOutcome.code)
    )
    methods = await session.scalars(
        select(PaymentMethod).where(PaymentMethod.active).order_by(PaymentMethod.code)
    )
    channels = await session.scalars(
        select(OrderChannel)
        .where(OrderChannel.active)
        .order_by(OrderChannel.sort, OrderChannel.code)
    )
    return ReferenceOut(
        claim_types=[
            ClaimTypeRef(
                code=t.code,
                description=t.description,
                direction=t.direction,
                required_evidence=t.required_evidence or [],
                reporter_roles=t.reporter_roles,
                response_window_days=t.response_window_days,
            )
            for t in types
        ],
        evidence_kinds=[CodeDescription(code=k.code, description=k.description) for k in kinds],
        platforms=[CodeName(code=p.code, name=p.name) for p in platforms],
        carriers=[CarrierRef(code=c.code, name=c.name, website=c.website) for c in carriers],
        claim_outcomes=[
            OutcomeRef(
                code=o.code,
                description=o.description,
                category=o.category,
                set_by=o.set_by,
                applies_to=o.applies_to,
            )
            for o in outcomes
        ],
        payment_methods=[PaymentMethodRef(code=m.code, label=m.label) for m in methods],
        order_channels=[
            OrderChannelRef(code=c.code, name=Labels(fr=c.name_fr, ar=c.name_ar, en=c.name_en))
            for c in channels
        ],
        label_words=list(await get_setting(session, "label_words")),
        limits={k: await get_setting(session, k) for k in FORM_LIMITS},
    )
