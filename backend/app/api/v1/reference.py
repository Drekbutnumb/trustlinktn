"""Reference data for the apps: everything a form needs, read from the lookup tables.

Public, no sign-in. The web/mobile apps build the claim form, the delivery report, the
evidence upload and the order book from this (never from hardcoded lists), so an admin
adding a claim type, carrier or payment method shows up without a new app release.
"""

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DbSession
from app.api.v1.my_store_schemas import Labels
from app.models.claims import ClaimOutcome, ClaimType, EvidenceKind
from app.models.commerce import Carrier, OrderChannel, PaymentMethod
from app.models.identity import Platform
from app.services.lookup_words import Worded as WordedRow
from app.services.lookup_words import descriptions_of, names_of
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


class LookupWords(BaseModel):
    """One text of a lookup row (claim type, outcome, evidence kind) in the app's three
    languages; null = not worded yet in that language (show the app's own word)."""

    fr: str | None
    ar: str | None
    en: str | None


class LookupNameIn(BaseModel):
    """A row's short name per language: send only the languages to change (all three for a new
    row); null or left out = unchanged."""

    fr: str | None = Field(default=None, min_length=1, max_length=80)
    ar: str | None = Field(default=None, min_length=1, max_length=80)
    en: str | None = Field(default=None, min_length=1, max_length=80)


class WordedOut(BaseModel):
    """The words of a lookup row: `description` (the older field) is `descriptions.en`."""

    name: LookupWords
    descriptions: LookupWords

    @staticmethod
    def words(row: WordedRow) -> dict[str, LookupWords]:
        return {
            "name": LookupWords(**names_of(row)),
            "descriptions": LookupWords(**descriptions_of(row)),
        }


class ClaimTypeRef(WordedOut):
    code: str
    description: str
    # buyer_to_seller | seller_to_buyer | either | to_delivery
    direction: str
    # At least one evidence kind from EVERY group is required.
    required_evidence: list[list[str]]
    # Delivery reports: who may file it ("buyer", "store"); null = anyone.
    reporter_roles: list[str] | None
    response_window_days: int


class EvidenceKindRef(WordedOut):
    code: str
    description: str


class CodeName(BaseModel):
    code: str
    name: str


class CarrierRef(CodeName):
    website: str | None


class OutcomeRef(WordedOut):
    code: str
    description: str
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


class LookupNamesOut(BaseModel):
    """The name of every code, inactive ones included (an older claim may carry a code no
    longer offered): a page showing a code reads its name here, in its locale."""

    claim_types: dict[str, LookupWords]
    claim_outcomes: dict[str, LookupWords]
    evidence_kinds: dict[str, LookupWords]


class ReferenceOut(BaseModel):
    claim_types: list[ClaimTypeRef]
    evidence_kinds: list[EvidenceKindRef]
    platforms: list[CodeName]
    carriers: list[CarrierRef]
    claim_outcomes: list[OutcomeRef]
    payment_methods: list[PaymentMethodRef]
    order_channels: list[OrderChannelRef]
    # Words the claim form hints against ("describe what happened, not the person").
    label_words: list[str]
    limits: dict[str, int | float]
    # The name of every claim type, outcome and evidence kind, inactive ones included.
    names: LookupNamesOut


@router.get("/reference", response_model=ReferenceOut, summary="Form reference data")
async def get_reference(session: DbSession) -> ReferenceOut:
    """Anyone, no sign-in. Active claim types (with required evidence), evidence kinds,
    platforms, delivery companies, claim outcomes, payment methods, order channels (where an
    order of the order book was taken), label words and form limits. Build forms from this, never
    from hardcoded lists.

    Claim types, outcomes and evidence kinds carry their words in fr / ar / en (`name`,
    `descriptions`; `description` is the English one); `names` has the name of every code,
    inactive ones included, for pages showing an older claim."""
    all_types = list(await session.scalars(select(ClaimType).order_by(ClaimType.code)))
    all_kinds = list(await session.scalars(select(EvidenceKind).order_by(EvidenceKind.code)))
    all_outcomes = list(await session.scalars(select(ClaimOutcome).order_by(ClaimOutcome.code)))
    types = [t for t in all_types if t.active]
    kinds = [k for k in all_kinds if k.active]
    outcomes = [o for o in all_outcomes if o.active]
    platforms = await session.scalars(
        select(Platform).where(Platform.active).order_by(Platform.code)
    )
    carriers = await session.scalars(select(Carrier).where(Carrier.active).order_by(Carrier.name))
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
                **WordedOut.words(t),
            )
            for t in types
        ],
        evidence_kinds=[
            EvidenceKindRef(code=k.code, description=k.description, **WordedOut.words(k))
            for k in kinds
        ],
        platforms=[CodeName(code=p.code, name=p.name) for p in platforms],
        carriers=[CarrierRef(code=c.code, name=c.name, website=c.website) for c in carriers],
        claim_outcomes=[
            OutcomeRef(
                code=o.code,
                description=o.description,
                category=o.category,
                set_by=o.set_by,
                applies_to=o.applies_to,
                **WordedOut.words(o),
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
        names=LookupNamesOut(
            claim_types={t.code: LookupWords(**names_of(t)) for t in all_types},
            claim_outcomes={o.code: LookupWords(**names_of(o)) for o in all_outcomes},
            evidence_kinds={k.code: LookupWords(**names_of(k)) for k in all_kinds},
        ),
    )
