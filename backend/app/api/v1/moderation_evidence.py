import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, DbSession, require_role
from app.api.v1.evidence import EvidenceOut
from app.models.claims import Evidence, Redaction
from app.models.users import User
from app.services import forensics, pdf_pages, video_evidence, video_review
from app.services.ai.cites import word_boxes
from app.services.ocr import reading_facts
from app.services.ocr_masks import label_of
from app.services.redaction import EvidenceViewer, RedactionService
from app.services.reporter_masks import to_pixels

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: evidence"])

Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Kind = Literal["face", "phone", "name", "address", "rib", "plate", "other"]


def get_redaction_service(
    request: Request, session: DbSession, settings: AppSettings
) -> RedactionService:
    state = request.app.state
    return RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)


Service = Annotated[RedactionService, Depends(get_redaction_service)]


def _staff_viewer(mod: User) -> EvidenceViewer:
    return EvidenceViewer(mod.id, staff=True)


class RedactionOut(BaseModel):
    id: uuid.UUID
    source: str
    kind: str
    label: Literal["phone", "email", "handle", "address", "name"] | None = Field(
        description="what the words of the screenshot show, for a box they proposed: a phone "
        "number, an e-mail, a @handle or an address line (`source` `ocr`), or a person's name "
        "(`source` `ai`, proposed once the claim is filed); null for the other boxes"
    )
    x: int
    y: int
    w: int
    h: int
    confidence: float | None
    status: str

    @classmethod
    def of(cls, r: Redaction) -> "RedactionOut":
        return cls(
            id=r.id,
            source=r.source,
            kind=r.kind,
            label=label_of(r.source, r.kind),
            x=r.x,
            y=r.y,
            w=r.w,
            h=r.h,
            confidence=r.confidence,
            status=r.status,
        )


class SimilarOut(BaseModel):
    evidence_id: uuid.UUID
    distance: int


class ReadingAmountOut(BaseModel):
    value: str
    currency: str | None
    as_written: str


class EvidenceReadingOut(BaseModel):
    """What was read in the image (staff only): the local OCR, plus the external vision
    model when one is configured (its reading first). A reading, not a finding: the
    file itself is the source of truth."""

    text: str | None
    description: str | None
    sources: list[str]
    phones: list[str]
    handles: list[str]
    links: list[str]
    dates: list[str]
    amounts: list[ReadingAmountOut]

    @classmethod
    def of(cls, ev: Evidence) -> "EvidenceReadingOut | None":
        fields = ev.extracted_fields or {}
        reading = fields.get("reading") or {}
        external = reading.get("external") or {}
        if not ev.ocr_text and not external:
            return None
        facts = reading.get("merged") or reading_facts(ev.ocr_text, fields)
        sources = []
        if (fields.get("ocr") or {}).get("engine"):
            sources.append(f"ocr/{fields['ocr']['engine']}")
        if external.get("provider"):
            sources.append(f"{external['provider']}/{external.get('model') or ''}".rstrip("/"))
        return cls(
            text=ev.ocr_text,
            description=external.get("description"),
            sources=sources,
            phones=facts.get("phones", []),
            handles=facts.get("handles", []),
            links=facts.get("links", []),
            dates=facts.get("dates", []),
            amounts=[ReadingAmountOut(**a) for a in facts.get("amounts", [])],
        )


class ReporterMaskPixelsOut(BaseModel):
    x: int
    y: int
    w: int
    h: int


class ReporterMaskOut(BaseModel):
    """A zone the reporter drew on their own screenshot before sending (CLM-3): a proposal for the
    masked copy, shares of the image (0..1). Adopt or dismiss them all with
    `POST /moderation/evidence/{id}/reporter-masks/decision`; nothing is published without it."""

    x: float
    y: float
    w: float
    h: float
    px: ReporterMaskPixelsOut | None = Field(
        description="the same zone in the review's pixels (`width` x `height`); null while the "
        "image is not processed"
    )
    decision: Literal["adopted", "dismissed"] | None = Field(
        description="null = waiting for a moderator; adopted = now a confirmed box (see "
        "`redactions`); dismissed = left out"
    )

    @classmethod
    def of(cls, raw: dict, width: int | None, height: int | None) -> "ReporterMaskOut":
        px = None
        if width and height:
            x, y, w, h = to_pixels(raw, width, height)
            px = ReporterMaskPixelsOut(x=x, y=y, w=w, h=h)
        return cls(
            x=raw["x"], y=raw["y"], w=raw["w"], h=raw["h"], px=px, decision=raw.get("decision")
        )


class KeyframeFaceOut(BaseModel):
    """A face the detector suggests on one still frame of a video: a proposal, in that frame's
    pixels (`width` x `height` of the frame). Nothing is applied to the video."""

    id: uuid.UUID
    x: int
    y: int
    w: int
    h: int
    confidence: float | None
    status: Literal["suggested", "confirmed", "rejected"]

    @classmethod
    def of(cls, face: dict) -> "KeyframeFaceOut":
        return cls(**{k: face.get(k) for k in cls.model_fields})


class KeyframeFaceDecisionIn(BaseModel):
    status: Literal["confirmed", "rejected"] = Field(
        description="confirmed: a face is there; rejected: it is not a face (the video itself is "
        "not changed either way)"
    )


class KeyframeOut(BaseModel):
    """One still frame of a video evidence (private, derived from the original: staff only)."""

    index: int
    frame: int = Field(description="frame number in the video")
    time_seconds: float | None = Field(description="where it is in the video; null if unknown")
    time_label: str | None = Field(description='the same as "0:42"')
    width: int
    height: int
    url: str = Field(description="the JPEG, a short-lived link (the same access as the original)")
    faces: list[KeyframeFaceOut]


class OcrWordOut(BaseModel):
    """One line the local OCR read on the original (staff only), in the image's pixels
    (`width` x `height`; for a PDF, of its rendered `page`)."""

    id: str = Field(description='"w0", "w1"... the ids the checks cite')
    text: str
    x: int
    y: int
    w: int
    h: int
    page: int | None = Field(description="a PDF's rendered page (0 = first); null for an image")


class EvidenceCiteOut(BaseModel):
    """A passed check of the claim that found what it looked for on these OCR lines: draw a
    box around them (a whole line, not only the word)."""

    check: str = Field(description="target_in_evidence | amount_in_evidence | dates_consistent")
    words: list[str]
    quote: str | None = Field(description="what was read there; null for a phone number")
    kind: Literal["phone", "wallet", "store", "amount", "date"]


class PictureSignOut(BaseModel):
    """A sign found inside the picture (staff only): a fact to look at, never a proof of
    editing (WhatsApp re-compresses, people crop)."""

    code: Literal["clock_before_messages", "line_compressed_differently", "not_a_screen_ratio"]
    params: dict = Field(
        description="clock_before_messages: clock, latest, minutes; line_compressed_differently: "
        "lines, level, median, factor; not_a_screen_ratio: width, height, ratio"
    )
    words: list[str] = Field(description="the OCR lines it is about (`ocr_words` ids)")


class LineLevelOut(BaseModel):
    """How much one OCR line changes when the picture is saved again (error level)."""

    id: str
    level: float


class SignsOut(BaseModel):
    """What the worker looked at inside the picture (staff only): the status-bar clock against
    the message times, the error level of each text line, the screen size. Signs, never a
    verdict; they only lower the fast-track confidence (check `screenshot_signs`)."""

    signs: list[PictureSignOut]
    lines: list[LineLevelOut]
    ratio: float | None = Field(description="long side / short side of the picture")
    ela_quality: int | None = Field(description="the JPEG quality the error levels were read at")
    ela_url: str | None = Field(
        description="the error-level picture (bright = changes more when saved again), a "
        "short-lived link; a derived file, staff only"
    )


class PdfPageOut(BaseModel):
    """One page of a PDF rendered as a picture by the worker (staff and the parties read these;
    the PDF file itself is opened only by staff, on purpose)."""

    index: int = Field(description="0 = the first page")
    width: int
    height: int
    url: str = Field(description="the PNG, a short-lived link")


class ReviewOut(BaseModel):
    evidence: EvidenceOut
    processing_status: str
    width: int | None
    height: int | None
    metadata: dict | None
    reading: EvidenceReadingOut | None
    redactions: list[RedactionOut]
    reporter_masks: list[ReporterMaskOut] = Field(
        description="the zones the reporter hid on their own screenshot: the starting point of the "
        "masked copy, waiting for your decision (a file with undecided ones is not published)"
    )
    keyframes: list[KeyframeOut] = Field(
        default_factory=list,
        description="a video's still frames with their time and the faces suggested on them "
        "(empty for any other file; `evidence.video` has the duration and size)",
    )
    similar: list[SimilarOut]
    published: bool
    claim_id: uuid.UUID | None
    entry_role: str | None
    preview_url: str
    published_url: str | None
    ocr_words: list[OcrWordOut] = Field(
        default_factory=list, description="the lines the local OCR read, with their boxes"
    )
    cited: list[EvidenceCiteOut] = Field(
        default_factory=list,
        description="the claim's passed checks that cite lines of this file (empty: none, or "
        "checked before the word ids)",
    )
    signs: SignsOut | None = Field(
        default=None, description="signs inside the picture; null: not looked at (not an image)"
    )
    pdf_pages: list[PdfPageOut] = Field(
        default_factory=list,
        description="a PDF's rendered pages (empty for any other file, or while it is not "
        "rendered); `preview_url` is then the first page, never the PDF file",
    )


class ToReviewOut(BaseModel):
    evidence: EvidenceOut
    claim_id: uuid.UUID
    claim_status: str
    entry_role: str
    entry_type: str
    suggested_boxes: int


class ClaimPublishOut(BaseModel):
    published: list[uuid.UUID]
    needs_review: list[uuid.UUID]


class BoxIn(BaseModel):
    """A box to blur, in the image's pixels (`width` x `height` of the review)."""

    kind: Kind = Field(description="what the box hides")
    x: int = Field(ge=0, description="left edge", examples=[120])
    y: int = Field(ge=0, description="top edge", examples=[40])
    w: int = Field(gt=0, description="width", examples=[200])
    h: int = Field(gt=0, description="height", examples=[60])


class RedactionDecisionIn(BaseModel):
    status: Literal["confirmed", "rejected"] = Field(
        description="confirmed: blurred in the published copy; rejected: left visible"
    )


@router.get("/evidence/to-review", response_model=list[ToReviewOut], summary="Evidence to review")
async def list_evidence_to_review(
    mod: Staff, svc: Service, limit: int = Query(default=50, ge=1, le=200)
) -> list[ToReviewOut]:
    """Moderator or admin. Evidence on open claims the other party can't see yet,
    oldest first. Reply evidence waits here until a moderator reviews its blur boxes and
    publishes.
    Errors: `403 forbidden`."""
    return [
        ToReviewOut(
            evidence=EvidenceOut.of(t.evidence, viewer=_staff_viewer(mod)),
            claim_id=t.claim_id,
            claim_status=t.claim_status,
            entry_role=t.entry_role,
            entry_type=t.entry_type,
            suggested_boxes=t.suggested_boxes,
        )
        for t in await svc.to_review(mod, limit)
    ]


async def _signs(ev: Evidence, svc: RedactionService) -> SignsOut | None:
    facts = forensics.facts_of(ev.extracted_fields)
    if facts is None:
        return None
    key = facts.get("ela_key")
    return SignsOut(
        signs=[PictureSignOut(**s) for s in forensics.signs_of(ev.extracted_fields)],
        lines=[LineLevelOut(**x) for x in facts.get("lines") or []],
        ratio=facts.get("ratio"),
        ela_quality=facts.get("ela_quality"),
        ela_url=await svc.presign(key) if key else None,
    )


async def _keyframes(ev: Evidence, svc: RedactionService) -> list[KeyframeOut]:
    return [
        KeyframeOut(
            index=k["index"],
            frame=k["frame"],
            time_seconds=k.get("time_seconds"),
            time_label=video_evidence.duration_label(k.get("time_seconds")),
            width=k["width"],
            height=k["height"],
            url=await svc.presign(k["key"]),
            faces=[KeyframeFaceOut.of(f) for f in k.get("faces") or []],
        )
        for k in video_evidence.keyframes_of(ev)
    ]


@router.get("/evidence/{evidence_id}", response_model=ReviewOut, summary="Open evidence to review")
async def get_evidence_review(evidence_id: uuid.UUID, mod: Staff, svc: Service) -> ReviewOut:
    """Moderator or admin (not a party to the claim). The file's metadata, what was read
    in it (OCR + the AI vision reading: text, phones, handles, links, dates, amounts), blur
    boxes (suggested and decided), near-identical files elsewhere, and links to the
    original (access audited with its reason) and to the published copy. A video:
    `evidence.video` (duration, size) and `keyframes` (the still frames with their time and the
    faces suggested on them). A PDF: `pdf_pages` (its rendered pages, read by the local OCR);
    the PDF file itself is fetched only on purpose (`GET /evidence/{id}/view?variant=original`,
    audited). A file of a case that is not yours (not assigned, not decided by you, closed, no
    masking left) needs a reason first (`POST /moderation/claims/{claim_id}/original-access`).
    Errors: `403 forbidden`, `403 conflict_of_interest`, `403 original_reason_required`
    (`claim_id`, `reasons`), `404 not_found`."""
    r = await svc.review(evidence_id, mod)
    ev = r.evidence
    pages = [
        PdfPageOut(
            index=p["index"],
            width=p["width"],
            height=p["height"],
            url=await svc.view_url(mod, ev.id, "page", p["index"]),
        )
        for p in pdf_pages.rendered(ev)
    ]
    if pdf_pages.pages_only(ev):
        preview = pages[0].url if pages else ""
    else:
        preview = await svc.view_url(mod, ev.id, "original")
    await svc.s.commit()
    return ReviewOut(
        evidence=EvidenceOut.of(ev, viewer=_staff_viewer(mod)),
        processing_status=ev.processing_status,
        width=ev.width,
        height=ev.height,
        metadata=ev.exif,
        reading=EvidenceReadingOut.of(ev),
        redactions=[RedactionOut.of(b) for b in r.redactions],
        reporter_masks=[ReporterMaskOut.of(b, ev.width, ev.height) for b in r.reporter_masks],
        keyframes=await _keyframes(ev, svc),
        similar=[SimilarOut(evidence_id=i, distance=d) for i, d in r.similar],
        published=ev.redacted_key is not None,
        claim_id=r.claim_id,
        entry_role=r.entry_role,
        preview_url=preview,
        published_url=await svc.presign(ev.redacted_key) if ev.redacted_key else None,
        ocr_words=[OcrWordOut(**w) for w in word_boxes(ev)],
        cited=[EvidenceCiteOut(**c) for c in r.cited],
        signs=await _signs(ev, svc),
        pdf_pages=pages,
    )


@router.post(
    "/evidence/{evidence_id}/redactions", response_model=RedactionOut, summary="Draw a blur box"
)
async def add_redaction_box(
    evidence_id: uuid.UUID, body: BoxIn, mod: Staff, svc: Service
) -> RedactionOut:
    """Moderator or admin (not a party). Adds a confirmed box. Returns it.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_processed` (image size not known yet), `400 not_publishable`, `422 invalid_box`
    (outside the image)."""
    box = await svc.add_box(mod, evidence_id, body.kind, body.x, body.y, body.w, body.h)
    await svc.s.commit()
    return RedactionOut.of(box)


class ReporterMasksDecisionIn(BaseModel):
    decision: Literal["adopt", "dismiss"] = Field(
        description="adopt: each zone becomes a confirmed blur box of yours (reject one later with "
        "the box decision); dismiss: the reporter's zones are left out"
    )


class ReporterMasksDecisionOut(BaseModel):
    decision: Literal["adopt", "dismiss"]
    redactions: list[RedactionOut] = Field(description="the confirmed boxes created (adopt)")


@router.post(
    "/evidence/{evidence_id}/reporter-masks/decision",
    response_model=ReporterMasksDecisionOut,
    summary="Adopt or dismiss the reporter's masks",
)
async def decide_reporter_masks(
    evidence_id: uuid.UUID, body: ReporterMasksDecisionIn, mod: Staff, svc: Service
) -> ReporterMasksDecisionOut:
    """Moderator or admin (not a party). The reporter's own zones (CLM-3) are only a proposal:
    adopt them (confirmed boxes, the published copy is re-rendered if there is one) or dismiss
    them. Until you decide, the file cannot be published.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    no_reporter_masks` (nothing waiting), `400 not_processed` (image size not known yet)."""
    boxes = await svc.decide_reporter_masks(mod, evidence_id, body.decision)
    await svc.s.commit()
    return ReporterMasksDecisionOut(
        decision=body.decision, redactions=[RedactionOut.of(b) for b in boxes]
    )


@router.post(
    "/redactions/{redaction_id}/decision",
    response_model=RedactionOut,
    summary="Confirm or reject a blur box",
)
async def decide_redaction_box(
    redaction_id: uuid.UUID, body: RedactionDecisionIn, mod: Staff, svc: Service
) -> RedactionOut:
    """Moderator or admin (not a party). Decides a suggested (or drawn) box. Returns it.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_publishable`."""
    box = await svc.decide(mod, redaction_id, body.status)
    await svc.s.commit()
    return RedactionOut.of(box)


@router.post(
    "/evidence/{evidence_id}/keyframes/{index}/faces/{face_id}/decision",
    response_model=KeyframeFaceOut,
    summary="Confirm or reject a face on a video frame",
)
async def decide_keyframe_face(
    evidence_id: uuid.UUID,
    index: int,
    face_id: uuid.UUID,
    body: KeyframeFaceDecisionIn,
    mod: Staff,
    svc: Service,
) -> KeyframeFaceOut:
    """Moderator or admin (not a party). Decides a face the detector suggested on a still frame
    of a video (`keyframes[].faces[]` of the evidence review): confirmed = a face is there,
    rejected = it is not. A decision records your look: nothing is applied to the video and
    nothing is published by it. Returns the face.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found` (no such video, frame
    or face)."""
    _, face = await video_review.decide_face(svc.s, mod, evidence_id, index, face_id, body.status)
    await svc.s.commit()
    return KeyframeFaceOut.of(face)


@router.post(
    "/evidence/{evidence_id}/publish", response_model=EvidenceOut, summary="Publish evidence"
)
async def publish_evidence(evidence_id: uuid.UUID, mod: Staff, svc: Service) -> EvidenceOut:
    """Moderator or admin (not a party). Renders the redacted copy (solid boxes, no
    metadata); the other party can then see it. The original is untouched.
    PDF / video: published as-is (you looked at it). Returns the evidence.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_processed` (still processing), `400 unreviewed_redactions` (decide every
    suggested box first), `400 not_publishable`."""
    ev = await svc.publish(mod, evidence_id)
    await svc.s.commit()
    return EvidenceOut.of(ev, viewer=_staff_viewer(mod))


@router.post(
    "/claims/{claim_id}/evidence/publish",
    response_model=ClaimPublishOut,
    summary="Publish a claim's reviewed evidence",
)
async def publish_claim_evidence(claim_id: uuid.UUID, mod: Staff, svc: Service) -> ClaimPublishOut:
    """Moderator or admin (not a party). Publishes every reviewed file of a claim at
    once (e.g. after reviewing a reply). Returns what was published and what still needs
    a review (undecided boxes, still processing, or failed).
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_publishable`."""
    published, pending = await svc.publish_claim(claim_id, mod)
    await svc.s.commit()
    return ClaimPublishOut(published=published, needs_review=pending)
