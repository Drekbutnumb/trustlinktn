"""The in-app recorder: an unboxing video (a buyer) or a packing video (a store), filmed in the
browser or the phone app with the server's own times.

1. `open`: the server opens a capture session: its time (`started_at`), a one-time nonce, the
   longest recording (`proof_video_max_seconds`), until when it may be finished
   (`proof_session_ttl_seconds`). The camera starts when the answer arrives.
2. `upload`: the browser stopped; it asks for the upload with the nonce. The server's time now is
   the recording's end (`stopped_at`); asked later than the longest recording plus the slack, the
   session is refused (`409 recording_too_late`). The evidence row and its presigned PUT are made
   by the evidence service (kind from `proof_recording_kinds`, size limits as any video).
3. `complete`: after the PUT, with the nonce again. The evidence service freezes the bytes and
   computes their sha256; the session keeps it with its two server times, the file is marked
   `captured_in_app` and starts at evidence level 2 (recorded live with the server's time), and it
   is kept in the locker: the order's purchase (a buyer's, or the store's side), or the purchase
   the session was opened for. A file whose bytes someone else already sent is not a live
   recording: it is kept, but not marked.

A session is the account's own (another account's session is `404`), used once (`409
recording_used`), and fresh (`409 recording_expired`). The video's own length is compared with the
server's window when the checks run (`evidence_strength`): a longer video was filmed before.
"""

import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.evidence import EvidenceOut
from app.api.v1.proof_schemas import (
    CaptureSessionIn,
    CaptureSessionOut,
    RecordingDoneOut,
    RecordingUploadOut,
)
from app.core.errors import NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.proofs import CaptureSession, ProofPurchase
from app.models.users import User
from app.services.evidence import EvidenceService
from app.services.evidence_strength import CONSISTENT
from app.services.proofs import rules
from app.services.proofs.common import ProofConflictError, int_setting, order_of
from app.services.proofs.keep import keep_files, live_count, purchase_for_order
from app.services.proofs.locker import ProofLockerService
from app.services.settings import get_setting

DAY = 86_400


def base_mime(mime: str) -> str:
    """ "video/webm;codecs=vp9,opus" -> "video/webm" (what MediaRecorder reports)."""
    return mime.split(";", 1)[0].strip().lower()


class RecorderService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis,
        evidence: EvidenceService,
        locker: ProofLockerService,
    ):
        self.s = session
        self.redis = redis
        self.evidence = evidence
        self.locker = locker

    async def _kind(self, purpose: str) -> tuple[str, str]:
        """(evidence kind, side) of a purpose, from `proof_recording_kinds`."""
        kinds = dict(await get_setting(self.s, "proof_recording_kinds"))
        row = kinds.get(purpose)
        if (
            not isinstance(row, dict)
            or not row.get("kind")
            or row.get("side")
            not in (
                "buyer",
                "store",
            )
        ):
            raise ValidationFailedError(f"unknown recording: {purpose}", code="invalid_purpose")
        return str(row["kind"]), str(row["side"])

    async def open(self, user: User, body: CaptureSessionIn) -> CaptureSessionOut:
        """`422 invalid_purpose`, `422 target_required` (an order or a purchase of the locker),
        `404 order_not_found` / `404 purchase_not_found`, `409 order_state_invalid` (packing: an
        order not in `proof_packing_order_states`), `409 proof_files_full`, `429 rate_limited`."""
        kind, side = await self._kind(body.purpose)
        purchase_id: uuid.UUID | None = None
        order_id: uuid.UUID | None = None
        if body.order_id is not None:
            order = await order_of(self.s, user, body.order_id, side)
            if side == "store":
                states = list(await get_setting(self.s, "proof_packing_order_states"))
                if order.status not in states:
                    raise ProofConflictError(
                        "a parcel is filmed while the order is packed", code="order_state_invalid"
                    )
            order_id = order.id
            existing = await self.s.scalar(
                select(ProofPurchase.id).where(
                    ProofPurchase.user_id == user.id,
                    ProofPurchase.side == side,
                    ProofPurchase.order_id == order.id,
                    ProofPurchase.removed_at.is_(None),
                )
            )
            if existing is not None:
                await self._room(existing)
        elif body.purchase_id is not None:
            purchase = await self.s.scalar(
                select(ProofPurchase).where(
                    ProofPurchase.id == body.purchase_id,
                    ProofPurchase.user_id == user.id,
                    ProofPurchase.side == side,
                    ProofPurchase.removed_at.is_(None),
                )
            )
            if purchase is None:
                raise NotFoundError("purchase not found", code="purchase_not_found")
            await self._room(purchase.id)
            purchase_id, order_id = purchase.id, purchase.order_id
        else:
            raise ValidationFailedError(
                "film an order or a purchase of your locker", code="target_required"
            )
        await hit(
            self.redis,
            f"proof-recordings:{user.id}",
            await int_setting(self.s, "proof_recordings_per_day"),
            DAY,
        )
        now = datetime.now(UTC)
        max_seconds = await int_setting(self.s, "proof_video_max_seconds")
        ttl = await int_setting(self.s, "proof_session_ttl_seconds")
        cs = CaptureSession(
            user_id=user.id,
            purpose=body.purpose,
            order_id=order_id,
            purchase_id=purchase_id,
            nonce=secrets.token_urlsafe(32),
            started_at=now,
            expires_at=now + timedelta(seconds=max(ttl, max_seconds)),
            max_seconds=max_seconds,
        )
        self.s.add(cs)
        await self.s.flush()
        return CaptureSessionOut(
            id=cs.id,
            purpose=cs.purpose,
            kind=kind,
            nonce=cs.nonce,
            started_at=cs.started_at,
            expires_at=cs.expires_at,
            max_seconds=cs.max_seconds,
            grace_seconds=await int_setting(self.s, "proof_recording_grace_seconds"),
            mimes=list(await get_setting(self.s, "proof_recording_mimes")),
            order_id=cs.order_id,
            purchase_id=cs.purchase_id,
        )

    async def _room(self, purchase_id: uuid.UUID) -> None:
        limit = await int_setting(self.s, "proof_files_per_purchase")
        if await live_count(self.s, purchase_id) >= limit:
            raise ProofConflictError(
                f"a purchase keeps {limit} files at most", code="proof_files_full"
            )

    async def _session(self, user: User, session_id: uuid.UUID, nonce: str) -> CaptureSession:
        cs = await self.s.get(CaptureSession, session_id, with_for_update=True)
        if (
            cs is None
            or cs.user_id != user.id
            or not hmac.compare_digest(cs.nonce.encode(), nonce.encode())
        ):
            raise NotFoundError("recording not found", code="recording_not_found")
        return cs

    async def upload(
        self, user: User, session_id: uuid.UUID, nonce: str, mime: str, size_bytes: int
    ) -> RecordingUploadOut:
        """The recording stopped: its server end time, its evidence row and the presigned PUT.
        `404 recording_not_found`, `409 recording_used`, `409 recording_too_late`, `409
        recording_expired`, `422 invalid_file_type`, the evidence upload's errors."""
        cs = await self._session(user, session_id, nonce)
        if cs.evidence_id is not None:
            raise ProofConflictError("this recording was already sent", code="recording_used")
        now = datetime.now(UTC)
        if not rules.complete_in_time(cs.expires_at, now):
            raise ProofConflictError("this recording is too old", code="recording_expired")
        grace = await int_setting(self.s, "proof_recording_grace_seconds")
        if not rules.upload_in_time(cs.started_at, now, cs.max_seconds, grace):
            raise ProofConflictError(
                "the recording ran longer than allowed", code="recording_too_late"
            )
        clean = base_mime(mime)
        if clean not in list(await get_setting(self.s, "proof_recording_mimes")):
            raise ValidationFailedError("this video type is not taken", code="invalid_file_type")
        kind, _ = await self._kind(cs.purpose)
        ticket = await self.evidence.create_upload(user.id, kind, clean, size_bytes)
        cs.evidence_id = ticket.evidence.id
        cs.stopped_at = now
        await self.s.flush()
        return RecordingUploadOut(
            evidence=EvidenceOut.of(ticket.evidence, user.id),
            upload_url=ticket.upload_url,
            headers=ticket.headers,
            expires_in=ticket.expires_in,
            stopped_at=now,
        )

    async def complete(self, user: User, session_id: uuid.UUID, nonce: str) -> RecordingDoneOut:
        """After the PUT: checks the bytes, keeps the sha256 with the server times and the file in
        the locker. Asked again once done, it answers the same. `404 recording_not_found`, `409
        recording_not_uploaded` (no upload asked yet), `409 recording_expired`, the evidence
        completion's errors (`400 upload_missing`: redo the PUT, then ask again)."""
        cs = await self._session(user, session_id, nonce)
        if cs.evidence_id is None:
            raise ProofConflictError("ask for the upload first", code="recording_not_uploaded")
        if cs.completed_at is None:
            if not rules.complete_in_time(cs.expires_at, datetime.now(UTC)):
                raise ProofConflictError("this recording is too old", code="recording_expired")
            ev = await self.evidence.complete(user.id, cs.evidence_id)
            cs.completed_at = datetime.now(UTC)
            cs.sha256 = ev.sha256
            if ev.duplicate_of_id is None:  # the same bytes from someone else: not live
                ev.captured_in_app = True
                ev.strength_level = max(ev.strength_level, CONSISTENT)
            await self.s.flush()
            purchase = await self._purchase_of(user, cs)
            await keep_files(self.s, user, purchase, [ev.id], check_kinds=False, enforce=False)
        purchase = await self._purchase_of(user, cs)
        built = await self.locker.one(user, purchase.id)
        file = next(f for f in built.files if f.evidence.id == cs.evidence_id)
        return RecordingDoneOut(purchase=built, file=file)

    async def _purchase_of(self, user: User, cs: CaptureSession) -> ProofPurchase:
        """Where the recording is kept: the purchase it was opened for (made again for its order
        if it was removed meanwhile), else the order's purchase on the recording's side."""
        if cs.purchase_id is not None:
            purchase = await self.s.get(ProofPurchase, cs.purchase_id)
            if purchase is not None and purchase.removed_at is None:
                return purchase
        _, side = await self._kind(cs.purpose)
        if cs.order_id is None:
            # a purchase outside removed while filming: a new one keeps the file (today)
            purchase = ProofPurchase(user_id=user.id, side="buyer", label=None)
            old = await self.s.get(ProofPurchase, cs.purchase_id) if cs.purchase_id else None
            if old is not None:
                purchase.store_url = old.store_url
                purchase.store_profile_id = old.store_profile_id
                purchase.purchased_on = old.purchased_on
                purchase.label = old.label
            self.s.add(purchase)
            await self.s.flush()
            cs.purchase_id = purchase.id
            return purchase
        order = await order_of(self.s, user, cs.order_id, side)
        purchase, _ = await purchase_for_order(self.s, user, order, side)
        return purchase
