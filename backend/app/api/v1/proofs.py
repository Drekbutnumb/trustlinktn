"""The proof locker "Mes preuves" and the in-app recorder (project-context 14, build step 4).

A buyer keeps the proofs of a purchase before any problem (the order confirmation, the payment
receipt, the store link and the day, an unboxing video filmed here); a store keeps its packing
video with its order. Everything is private to the account (and staff). A kept file is attached
to a claim later in one tap: pass its `evidence.id` in the claim's `evidence_ids` (no re-upload).
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.api.v1.proof_schemas import (
    CaptureSessionIn,
    CaptureSessionOut,
    OrderProofsOut,
    PickableFileOut,
    ProofFilesIn,
    ProofPurchaseIn,
    ProofPurchaseOut,
    ProofPurchasePageOut,
    ProofPurchasePatchIn,
    ProofReferenceOut,
    RecordingCompleteIn,
    RecordingDoneOut,
    RecordingUploadIn,
    RecordingUploadOut,
)
from app.core.crypto import get_crypto
from app.services.evidence import EvidenceService
from app.services.proofs.locker import ProofLockerService
from app.services.proofs.recorder import RecorderService

router = APIRouter(prefix="/api/v1", tags=["proofs"])


def get_locker(request: Request, session: DbSession, settings: AppSettings) -> ProofLockerService:
    return ProofLockerService(
        session, request.app.state.s3_public, settings.s3_bucket_evidence, get_crypto()
    )


Locker = Annotated[ProofLockerService, Depends(get_locker)]


def get_recorder(
    request: Request, session: DbSession, redis: RedisDep, settings: AppSettings, locker: Locker
) -> RecorderService:
    state = request.app.state
    evidence = EvidenceService(
        session, redis, state.s3, state.s3_public, settings.s3_bucket_evidence
    )
    return RecorderService(session, redis, evidence, locker)


Recorder = Annotated[RecorderService, Depends(get_recorder)]


@router.get("/proofs/reference", response_model=ProofReferenceOut, summary="The locker's limits")
async def get_proofs_reference(user: CurrentUser, locker: Locker) -> ProofReferenceOut:
    """Signed in. The kinds a kept file may be, the recorder's limits (longest recording, slack,
    session time, video types), the files per purchase and the lengths of the words (settings
    rows: build the page from this, never from a hard-coded list)."""
    return await locker.reference()


# ---------- the recorder (before /me/proofs/{purchase_id}: its paths are fixed words) ----------


@router.post(
    "/me/proofs/recordings",
    response_model=CaptureSessionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Open an in-app recording",
)
async def open_recording(
    body: CaptureSessionIn, user: CurrentUser, recorder: Recorder, session: DbSession
) -> CaptureSessionOut:
    """Signed in. The server opens a capture session with its own time (`started_at`) and a
    one-time `nonce`: start the camera now, stop at `max_seconds` at the latest. `unboxing`: your
    parcel, for one of your orders (`order_id`) or a purchase of your locker (`purchase_id`);
    `packing`: an order of your verified store (`order_id`) while it is packed.

    Errors: `422 invalid_purpose`, `422 target_required`, `404 order_not_found`, `404
    purchase_not_found`, `404 no_store` / `403 store_not_verified` (packing), `409
    order_state_invalid`, `409 proof_files_full`, `429 rate_limited`."""
    out = await recorder.open(user, body)
    await session.commit()
    return out


@router.post(
    "/me/proofs/recordings/{session_id}/upload",
    response_model=RecordingUploadOut,
    summary="Send the recording",
)
async def upload_recording(
    session_id: uuid.UUID,
    body: RecordingUploadIn,
    user: CurrentUser,
    recorder: Recorder,
    session: DbSession,
) -> RecordingUploadOut:
    """The recording stopped: the server's time now is its end (`stopped_at`). Returns the
    evidence record and a presigned URL: PUT the bytes to it with the given headers (no
    Authorization header), then call `completeRecording`. Once per session.

    Errors: `404 recording_not_found` (unknown, another account's, wrong nonce), `409
    recording_used`, `409 recording_too_late` (asked after max_seconds + grace_seconds), `409
    recording_expired`, `422 invalid_file_type`, `422 file_too_large`, `429 rate_limited`."""
    out = await recorder.upload(user, session_id, body.nonce, body.mime, body.size_bytes)
    await session.commit()
    return out


@router.post(
    "/me/proofs/recordings/{session_id}/complete",
    response_model=RecordingDoneOut,
    summary="Finish the recording",
)
async def complete_recording(
    session_id: uuid.UUID,
    body: RecordingCompleteIn,
    user: CurrentUser,
    recorder: Recorder,
    session: DbSession,
) -> RecordingDoneOut:
    """After the PUT. The server checks the bytes, keeps their SHA-256 with its two times, marks
    the file as filmed in the app (evidence level 2 at least while nothing makes it suspect) and
    keeps it in the locker: the order's purchase, or the purchase the recording was opened for.
    The file is private (a video is never public). Asked again once done: the same answer.

    Errors: `404 recording_not_found`, `409 recording_not_uploaded`, `409 recording_expired`,
    `400 upload_missing` (redo the PUT, then ask again), `422 upload_mismatch`, `422
    invalid_file_type`."""
    out = await recorder.complete(user, session_id, body.nonce)
    await session.commit()
    return out


# ---------- the locker ----------


@router.get(
    "/me/proofs/files",
    response_model=list[PickableFileOut],
    summary="My kept files (to attach)",
)
async def list_kept_files(
    user: CurrentUser,
    locker: Locker,
    usable: bool = Query(True, description="only the files a claim may still take"),
    kinds: Annotated[
        list[str] | None, Query(description="only these evidence kinds (repeat the key)")
    ] = None,
    images: bool = Query(False, description="only pictures"),
) -> list[PickableFileOut]:
    """Signed in. Every file of your locker (your purchases and your store's orders), the newest
    purchases first, each with the purchase it is kept in: "Depuis mes preuves" in the claim
    window, a reply and Vérifier's proof of purchase. Attach one by its `evidence.id` (the same
    file, no re-upload); once part of a claim it is no longer `usable`."""
    return await locker.files(user, usable_only=usable, kinds=kinds, images_only=images)


@router.get(
    "/me/proofs/orders/{order_id}",
    response_model=OrderProofsOut,
    summary="What I keep for one order",
)
async def get_order_proofs(
    order_id: uuid.UUID,
    user: CurrentUser,
    locker: Locker,
    side: Literal["buyer", "store"] = "buyer",
) -> OrderProofsOut:
    """Signed in. The purchase of your locker for this order (null when nothing is kept yet):
    `buyer` for an order of yours (Marché or order book), `store` for an order of your verified
    store (its packing videos). Only you see it.

    Errors: `404 order_not_found`, `404 no_store` / `403 store_not_verified` (side store)."""
    return await locker.for_order(user, order_id, side)


@router.get("/me/proofs", response_model=ProofPurchasePageOut, summary="Mes preuves")
async def list_proof_purchases(
    user: CurrentUser,
    locker: Locker,
    side: Literal["buyer", "store"] = "buyer",
    cursor: str | None = None,
    limit: int = Query(20, ge=1, le=50),
) -> ProofPurchasePageOut:
    """Signed in. Your purchases and their kept files, the newest first (`side=store`: your
    store's orders). Includes the proofs of purchase sent from Vérifier. Private to you.

    Errors: `422 invalid_cursor`."""
    return await locker.mine(user, side=side, cursor=cursor, limit=limit)


@router.post(
    "/me/proofs",
    response_model=ProofPurchaseOut,
    status_code=status.HTTP_201_CREATED,
    summary="Keep a purchase",
)
async def create_proof_purchase(
    body: ProofPurchaseIn, user: CurrentUser, locker: Locker, session: DbSession
) -> ProofPurchaseOut:
    """Signed in. "Garder une preuve": an order of yours (`order_id`: the same purchase again
    when it exists), or a purchase outside the platform (`store_url` and / or `label`, the day:
    today by default). Files you already uploaded can be kept at once (`evidence_ids`).

    Errors: `404 order_not_found`, `422 order_required` (side store), `422
    store_or_label_required`, `422 not_a_store`, `422 invalid_date`, `422 evidence_invalid`, `422
    kind_not_kept`, `409 proof_files_full`."""
    out = await locker.create(user, body)
    await session.commit()
    return out


@router.get("/me/proofs/{purchase_id}", response_model=ProofPurchaseOut, summary="One purchase")
async def get_proof_purchase(
    purchase_id: uuid.UUID, user: CurrentUser, locker: Locker
) -> ProofPurchaseOut:
    """Signed in, your own purchase. Errors: `404 purchase_not_found`."""
    return await locker.one(user, purchase_id)


@router.patch(
    "/me/proofs/{purchase_id}", response_model=ProofPurchaseOut, summary="Change a purchase"
)
async def patch_proof_purchase(
    purchase_id: uuid.UUID,
    body: ProofPurchasePatchIn,
    user: CurrentUser,
    locker: Locker,
    session: DbSession,
) -> ProofPurchaseOut:
    """Only the fields sent change (null clears one). The store and the day of an order's
    purchase come from the order.

    Errors: `404 purchase_not_found`, `422 fixed_by_order`, `422 store_or_label_required`, `422
    not_a_store`, `422 invalid_date`."""
    out = await locker.update(user, purchase_id, body.model_dump(include=body.model_fields_set))
    await session.commit()
    return out


@router.delete(
    "/me/proofs/{purchase_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Take a purchase out of the locker",
)
async def delete_proof_purchase(
    purchase_id: uuid.UUID, user: CurrentUser, locker: Locker, session: DbSession
) -> Response:
    """The purchase and its files leave the locker. The files stay your evidence: a claim they
    joined keeps them. Errors: `404 purchase_not_found`."""
    await locker.remove(user, purchase_id)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/me/proofs/{purchase_id}/files",
    response_model=ProofPurchaseOut,
    summary="Keep files in a purchase",
)
async def add_proof_files(
    purchase_id: uuid.UUID,
    body: ProofFilesIn,
    user: CurrentUser,
    locker: Locker,
    session: DbSession,
) -> ProofPurchaseOut:
    """Your uploads (`POST /evidence/uploads`, then complete). A file kept in another purchase
    moves here.

    Errors: `404 purchase_not_found`, `422 evidence_invalid`, `422 kind_not_kept`, `409
    proof_files_full`."""
    out = await locker.add_files(user, purchase_id, body.evidence_ids)
    await session.commit()
    return out


@router.delete(
    "/me/proofs/{purchase_id}/files/{file_id}",
    response_model=ProofPurchaseOut,
    summary="Take a file out of a purchase",
)
async def remove_proof_file(
    purchase_id: uuid.UUID,
    file_id: uuid.UUID,
    user: CurrentUser,
    locker: Locker,
    session: DbSession,
) -> ProofPurchaseOut:
    """The file leaves the locker (it stays your evidence). Errors: `404 purchase_not_found`,
    `404 file_not_found`."""
    out = await locker.remove_file(user, purchase_id, file_id)
    await session.commit()
    return out
