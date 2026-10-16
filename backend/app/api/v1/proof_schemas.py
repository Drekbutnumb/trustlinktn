"""Shapes of the proof locker "Mes preuves" and the in-app recorder (`api/v1/proofs.py`)."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.evidence import EvidenceOut

Side = Literal["buyer", "store"]


class RecordingKindOut(BaseModel):
    kind: str = Field(description="the evidence kind the recording is kept as")
    side: Side = Field(description="buyer: her parcel; store: an order of the verified store")


class ProofReferenceOut(BaseModel):
    """The locker's limits and lists (settings rows): build the page from this."""

    kinds: list[str] = Field(
        description="evidence kinds a kept file may be (`proof_kinds`; their names: "
        "GET /reference evidence_kinds)"
    )
    recording_kinds: dict[str, RecordingKindOut] = Field(
        description="purpose -> what a recording is kept as and who films it "
        "(`proof_recording_kinds`): unboxing (a buyer), packing (a store)"
    )
    packing_order_states: list[str] = Field(
        description="the order states a store films its packing in"
    )
    video_max_seconds: int = Field(description="the recorder stops by itself after this")
    grace_seconds: int = Field(
        description="slack between the server's start and the camera's (the upload must be asked "
        "within video_max_seconds + grace_seconds)"
    )
    session_ttl_seconds: int = Field(description="an opened recording must be uploaded by then")
    recording_mimes: list[str] = Field(description="the containers a recording may be sent as")
    files_per_purchase: int
    label_max_chars: int
    note_max_chars: int


class ProofStoreOut(BaseModel):
    profile_id: uuid.UUID | None = Field(description="null: a store TrustLinkTN has no record of")
    name: str
    slug: str | None = Field(description="its store page /stores/<slug>, when it has one")
    url: str | None = Field(description="its page elsewhere (Facebook, Instagram...)")
    platform: str | None


class ProofOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    source: Literal["book", "market"] = Field(
        description="market: placed on the Marché; book: typed in the store's order book"
    )
    status: str


class ProofClaimRefOut(BaseModel):
    claim_id: uuid.UUID = Field(description="the dispute this file is part of (/disputes/<id>)")
    case_number: str | None = Field(description="its public code when it is a public dispute")


class ProofRatingRefOut(BaseModel):
    id: uuid.UUID
    status: str = Field(description="pending (a moderator checks it) | published | rejected")


class ProofRecordingOut(BaseModel):
    """A file filmed in the app: the server's own times and the file's fingerprint."""

    purpose: str = Field(description="unboxing | packing")
    started_at: datetime = Field(description="the server's time when the recording opened")
    stopped_at: datetime | None = Field(description="the server's time when the upload was asked")
    seconds: float | None = Field(description="stopped_at - started_at")
    sha256: str | None = Field(description="the file's SHA-256 (hex), computed by the server")
    fits: bool | None = Field(
        description="the video is no longer than the server's window (plus the slack); null "
        "while its length is not read yet"
    )


class KeptFileOut(BaseModel):
    id: uuid.UUID = Field(description="the file's place in the locker (remove with it)")
    purchase_id: uuid.UUID
    side: Side
    evidence: EvidenceOut
    view_url: str | None = Field(
        description="a short-lived link to the original (you only; GET /evidence/{id}/view "
        "gives a fresh one)"
    )
    kept_at: datetime
    captured_in_app: bool = Field(
        description="filmed in the app with the server's time (evidence level 2 at least while "
        "nothing makes it suspect)"
    )
    usable: bool = Field(
        description="can be attached to a claim now (not part of a claim yet, not a ticket's)"
    )
    in_claim: ProofClaimRefOut | None
    rating: ProofRatingRefOut | None = Field(description="the Vérifier proof of purchase it backs")
    recording: ProofRecordingOut | None


class ProofPurchaseOut(BaseModel):
    id: uuid.UUID
    side: Side = Field(description="buyer: a purchase of yours; store: an order of your store")
    order: ProofOrderOut | None = Field(description="null: a purchase outside the platform")
    store: ProofStoreOut | None
    store_url: str | None = Field(description="the store link you gave (a purchase outside)")
    purchased_on: date | None
    label: str | None
    note: str | None = Field(description="your private note")
    files: list[KeptFileOut]
    files_max: int
    created_at: datetime
    updated_at: datetime


class ProofPurchasePageOut(BaseModel):
    items: list[ProofPurchaseOut]
    next_cursor: str | None = Field(description="pass back as ?cursor= (null: no more)")


class ProofPurchaseIn(BaseModel):
    """An order of yours (`order_id`, its store and day come from the order), or a purchase
    outside: the store link and/or a few words, the day (today when not given)."""

    order_id: uuid.UUID | None = None
    side: Side = Field(default="buyer", description="store: an order of your verified store")
    store_url: str | None = Field(default=None, max_length=500, examples=["instagram.com/chic"])
    purchased_on: date | None = None
    label: str | None = Field(default=None, max_length=500, examples=["Robe noire, taille M"])
    note: str | None = Field(default=None, max_length=5000)
    evidence_ids: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=20,
        description="files you already uploaded (POST /evidence/uploads) to keep at once",
    )


class ProofPurchasePatchIn(BaseModel):
    """Only the fields sent change; null clears one (a purchase of an order keeps its order)."""

    store_url: str | None = Field(default=None, max_length=500)
    purchased_on: date | None = None
    label: str | None = Field(default=None, max_length=500)
    note: str | None = Field(default=None, max_length=5000)


class ProofFilesIn(BaseModel):
    evidence_ids: list[uuid.UUID] = Field(
        min_length=1, max_length=20, description="your uploads (POST /evidence/uploads, complete)"
    )


class OrderProofsOut(BaseModel):
    side: Side
    purchase: ProofPurchaseOut | None = Field(description="null: nothing kept for this order yet")


class CaptureSessionIn(BaseModel):
    purpose: str = Field(
        max_length=16,
        description="a key of GET /proofs/reference recording_kinds: unboxing (your parcel) or "
        "packing (an order of your verified store)",
        examples=["unboxing"],
    )
    order_id: uuid.UUID | None = Field(
        default=None, description="the order filmed (yours, or your store's for packing)"
    )
    purchase_id: uuid.UUID | None = Field(
        default=None, description="a purchase of your locker (a purchase outside)"
    )


class CaptureSessionOut(BaseModel):
    id: uuid.UUID
    purpose: str
    kind: str = Field(description="the evidence kind the recording is kept as")
    nonce: str = Field(description="send it back with the upload and the completion (once)")
    started_at: datetime = Field(description="the server's time: the recording starts now")
    expires_at: datetime
    max_seconds: int
    grace_seconds: int
    mimes: list[str]
    order_id: uuid.UUID | None
    purchase_id: uuid.UUID | None


class RecordingUploadIn(BaseModel):
    nonce: str = Field(min_length=16, max_length=64)
    mime: str = Field(max_length=64, examples=["video/webm"])
    size_bytes: int = Field(gt=0)


class RecordingUploadOut(BaseModel):
    evidence: EvidenceOut
    upload_url: str
    method: str = "PUT"
    headers: dict[str, str]
    expires_in: int
    stopped_at: datetime = Field(description="the server's end time of the recording")


class RecordingCompleteIn(BaseModel):
    nonce: str = Field(min_length=16, max_length=64)


class RecordingDoneOut(BaseModel):
    purchase: ProofPurchaseOut
    file: KeptFileOut


class ProofPurchaseRefOut(BaseModel):
    """Which purchase a file is kept in (the picker groups files by it)."""

    id: uuid.UUID
    side: Side
    order: ProofOrderOut | None
    store: ProofStoreOut | None
    store_url: str | None
    purchased_on: date | None
    label: str | None


class PickableFileOut(KeptFileOut):
    purchase: ProofPurchaseRefOut
