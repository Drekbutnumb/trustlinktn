"""The locker "Mes preuves": the purchases of an account and the files kept in them.

A purchase is an order of hers (a Marché order or an order-book order: its store and day come from
the order), or a purchase outside the platform (a store link and / or a few words, the day). A
store keeps the files of its own orders the same way (`side` store: its packing videos). Files are
the account's evidence rows: kept here before any problem, attached to a claim later in one tap
(`files(usable_only=True)` lists the ones a claim may take). Private: only the account reads its
locker (and staff, through the claims a file joins). Removing a purchase or a file takes it out of
the locker only: the evidence stays, and a claim it joined keeps it.
"""

import asyncio
import uuid
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.evidence import EvidenceOut
from app.api.v1.proof_schemas import (
    KeptFileOut,
    OrderProofsOut,
    PickableFileOut,
    ProofClaimRefOut,
    ProofOrderOut,
    ProofPurchaseIn,
    ProofPurchaseOut,
    ProofPurchasePageOut,
    ProofPurchaseRefOut,
    ProofRatingRefOut,
    ProofRecordingOut,
    ProofReferenceOut,
    ProofStoreOut,
    RecordingKindOut,
)
from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.core.tz import tunis_today
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.commerce import Order, StoreRating
from app.models.identity import Identifier, Profile
from app.models.proofs import CaptureSession, ProofFile, ProofPurchase
from app.models.users import User
from app.services import video_evidence
from app.services.identity.normalize import NormalizationError
from app.services.identity.profile_url import ParsedProfile, parse_profile_url
from app.services.market_orders.common import store_lines
from app.services.paging import cut, decode_cursor, older_than
from app.services.proofs import rules
from app.services.proofs.common import (
    attachable,
    check_side,
    int_setting,
    order_of,
    ticket_files,
)
from app.services.proofs.keep import keep_files, purchase_for_order
from app.services.redaction import VIEW_URL_TTL
from app.services.settings import get_setting

# The picker lists this many files at most (the newest purchases first).
PICKER_MAX = 200


class ProofLockerService:
    def __init__(self, session: AsyncSession, s3_public, bucket: str, crypto: IdentifierCrypto):
        self.s = session
        self.s3_public = s3_public
        self.bucket = bucket
        self.crypto = crypto

    # ---------- the reference ----------

    async def reference(self) -> ProofReferenceOut:
        kinds = await get_setting(self.s, "proof_recording_kinds")
        return ProofReferenceOut(
            kinds=list(await get_setting(self.s, "proof_kinds")),
            recording_kinds={k: RecordingKindOut(**v) for k, v in dict(kinds).items()},
            packing_order_states=list(await get_setting(self.s, "proof_packing_order_states")),
            video_max_seconds=await int_setting(self.s, "proof_video_max_seconds"),
            grace_seconds=await int_setting(self.s, "proof_recording_grace_seconds"),
            session_ttl_seconds=await int_setting(self.s, "proof_session_ttl_seconds"),
            recording_mimes=list(await get_setting(self.s, "proof_recording_mimes")),
            files_per_purchase=await int_setting(self.s, "proof_files_per_purchase"),
            label_max_chars=await int_setting(self.s, "proof_label_max_chars"),
            note_max_chars=await int_setting(self.s, "proof_note_max_chars"),
        )

    # ---------- reading ----------

    async def mine(
        self, user: User, *, side: str = "buyer", cursor: str | None = None, limit: int = 20
    ) -> ProofPurchasePageOut:
        """The account's purchases on `side`, the newest first (keyset paging)."""
        check_side(side)
        stmt = select(ProofPurchase).where(
            ProofPurchase.user_id == user.id,
            ProofPurchase.side == side,
            ProofPurchase.removed_at.is_(None),
        )
        after = decode_cursor(cursor)
        if after is not None:
            stmt = stmt.where(older_than(ProofPurchase.created_at, ProofPurchase.id, after))
        rows = list(
            await self.s.scalars(
                stmt.order_by(ProofPurchase.created_at.desc(), ProofPurchase.id.desc()).limit(
                    limit + 1
                )
            )
        )
        page, next_cursor = cut(rows, limit)
        return ProofPurchasePageOut(items=await self.build(user, page), next_cursor=next_cursor)

    async def _purchase(
        self, user: User, purchase_id: uuid.UUID, *, lock: bool = False
    ) -> ProofPurchase:
        stmt = select(ProofPurchase).where(
            ProofPurchase.id == purchase_id,
            ProofPurchase.user_id == user.id,
            ProofPurchase.removed_at.is_(None),
        )
        purchase = await self.s.scalar(stmt.with_for_update() if lock else stmt)
        if purchase is None:
            raise NotFoundError("purchase not found", code="purchase_not_found")
        return purchase

    async def one(self, user: User, purchase_id: uuid.UUID) -> ProofPurchaseOut:
        return (await self.build(user, [await self._purchase(user, purchase_id)]))[0]

    async def for_order(self, user: User, order_id: uuid.UUID, side: str) -> OrderProofsOut:
        """What the account keeps for one of its orders (the order page's block)."""
        check_side(side)
        order = await order_of(self.s, user, order_id, side)
        purchase = await self.s.scalar(
            select(ProofPurchase).where(
                ProofPurchase.user_id == user.id,
                ProofPurchase.side == side,
                ProofPurchase.order_id == order.id,
                ProofPurchase.removed_at.is_(None),
            )
        )
        built = (await self.build(user, [purchase]))[0] if purchase is not None else None
        return OrderProofsOut(side=side, purchase=built)  # type: ignore[arg-type]

    async def files(
        self,
        user: User,
        *,
        usable_only: bool = True,
        kinds: list[str] | None = None,
        images_only: bool = False,
    ) -> list[PickableFileOut]:
        """Every file of the locker (both sides), the newest purchases first: the claim window's
        and Vérifier's "Depuis mes preuves". `usable_only`: the ones a claim may still take."""
        purchases = list(
            await self.s.scalars(
                select(ProofPurchase)
                .where(ProofPurchase.user_id == user.id, ProofPurchase.removed_at.is_(None))
                .order_by(ProofPurchase.created_at.desc(), ProofPurchase.id.desc())
            )
        )
        out: list[PickableFileOut] = []
        for built in await self.build(user, purchases):
            ref = ProofPurchaseRefOut(
                id=built.id,
                side=built.side,
                order=built.order,
                store=built.store,
                store_url=built.store_url,
                purchased_on=built.purchased_on,
                label=built.label,
            )
            for f in built.files:
                if usable_only and not f.usable:
                    continue
                if kinds and f.evidence.kind not in kinds:
                    continue
                if images_only and not f.evidence.mime.startswith("image/"):
                    continue
                out.append(PickableFileOut(**f.model_dump(), purchase=ref))
                if len(out) >= PICKER_MAX:
                    return out
        return out

    # ---------- writing ----------

    async def _store_of(self, store_url: str) -> tuple[str, uuid.UUID | None]:
        """A store link as kept (its canonical form) and the store on record, if any.
        `422 not_a_store` when the link is not a store's page."""
        try:
            parsed = parse_profile_url(store_url)
        except NormalizationError as exc:
            raise ValidationFailedError("that link is not a store", code="not_a_store") from exc
        if not isinstance(parsed, ParsedProfile):
            raise ValidationFailedError("that link is not a store", code="not_a_store")
        profile_id = await self.s.scalar(
            select(Profile.id)
            .join(Identifier, Identifier.id == Profile.identifier_id)
            .where(
                Identifier.type_code == "profile",
                Identifier.value_hmac == self.crypto.hmac("profile", parsed.key),
            )
        )
        return parsed.url, profile_id

    @staticmethod
    def _day(value: date | None) -> date:
        day = value or tunis_today()
        if day > tunis_today():
            raise ValidationFailedError("that day is in the future", code="invalid_date")
        return day

    async def create(self, user: User, body: ProofPurchaseIn) -> ProofPurchaseOut:
        """A purchase of an order of the account (the same one again when it exists: "Garder une
        preuve" twice opens the same purchase), or a purchase outside: a store link and / or a few
        words, the day (today by default). Files already uploaded can be kept at once.

        `404 order_not_found`, `422 order_required` (a store's side needs its order), `422
        store_or_label_required`, `422 not_a_store`, `422 invalid_date`, the files' errors
        (`keep.keep_files`)."""
        side = check_side(body.side)
        label_max = await int_setting(self.s, "proof_label_max_chars")
        note_max = await int_setting(self.s, "proof_note_max_chars")
        label = rules.clean_label(body.label, label_max)
        note = rules.clean_text(body.note, note_max)
        if body.order_id is not None:
            order = await order_of(self.s, user, body.order_id, side)
            purchase, made = await purchase_for_order(self.s, user, order, side)
            if made or label:
                purchase.label = label or purchase.label
            if note:
                purchase.note = note
        else:
            if side != "buyer":
                raise ValidationFailedError("a store keeps proofs with its order", "order_required")
            url = (body.store_url or "").strip()
            if not url and not label:
                raise ValidationFailedError(
                    "give the store link or a few words", code="store_or_label_required"
                )
            store_url, profile_id = await self._store_of(url) if url else (None, None)
            purchase = ProofPurchase(
                user_id=user.id,
                side="buyer",
                store_url=store_url,
                store_profile_id=profile_id,
                purchased_on=self._day(body.purchased_on),
                label=label,
                note=note,
            )
            self.s.add(purchase)
            await self.s.flush()
        if body.evidence_ids:
            await keep_files(self.s, user, purchase, body.evidence_ids)
        await self.s.flush()
        await self.s.refresh(purchase)
        return (await self.build(user, [purchase]))[0]

    async def update(
        self, user: User, purchase_id: uuid.UUID, fields: dict[str, Any]
    ) -> ProofPurchaseOut:
        """Changes the fields sent (null clears one). The store and the day of an order's purchase
        come from the order: `422 fixed_by_order`."""
        purchase = await self._purchase(user, purchase_id, lock=True)
        if purchase.order_id is not None and ({"store_url", "purchased_on"} & fields.keys()):
            raise ValidationFailedError(
                "the store and the day come from the order", code="fixed_by_order"
            )
        if "label" in fields:
            purchase.label = rules.clean_label(
                fields["label"], await int_setting(self.s, "proof_label_max_chars")
            )
        if "note" in fields:
            purchase.note = rules.clean_text(
                fields["note"], await int_setting(self.s, "proof_note_max_chars")
            )
        if "purchased_on" in fields:
            purchase.purchased_on = self._day(fields["purchased_on"])
        if "store_url" in fields:
            url = (fields["store_url"] or "").strip()
            purchase.store_url, purchase.store_profile_id = (
                await self._store_of(url) if url else (None, None)
            )
        if purchase.order_id is None and not purchase.store_url and not purchase.label:
            raise ValidationFailedError(
                "give the store link or a few words", code="store_or_label_required"
            )
        purchase.updated_at = func.now()
        await self.s.flush()
        await self.s.refresh(purchase)
        return (await self.build(user, [purchase]))[0]

    async def remove(self, user: User, purchase_id: uuid.UUID) -> None:
        """Takes the purchase and its files out of the locker. The files stay the account's
        evidence (a claim they joined keeps them; they can be kept again elsewhere)."""
        purchase = await self._purchase(user, purchase_id, lock=True)
        now = datetime.now(UTC)
        purchase.removed_at = now
        for f in await self.s.scalars(
            select(ProofFile).where(
                ProofFile.purchase_id == purchase.id, ProofFile.removed_at.is_(None)
            )
        ):
            f.removed_at = now
        await self.s.flush()

    async def add_files(
        self, user: User, purchase_id: uuid.UUID, evidence_ids: list[uuid.UUID]
    ) -> ProofPurchaseOut:
        purchase = await self._purchase(user, purchase_id, lock=True)
        await keep_files(self.s, user, purchase, evidence_ids)
        await self.s.refresh(purchase)
        return (await self.build(user, [purchase]))[0]

    async def remove_file(
        self, user: User, purchase_id: uuid.UUID, file_id: uuid.UUID
    ) -> ProofPurchaseOut:
        purchase = await self._purchase(user, purchase_id, lock=True)
        row = await self.s.scalar(
            select(ProofFile).where(
                ProofFile.id == file_id,
                ProofFile.purchase_id == purchase.id,
                ProofFile.removed_at.is_(None),
            )
        )
        if row is None:
            raise NotFoundError("file not found", code="file_not_found")
        row.removed_at = datetime.now(UTC)
        purchase.updated_at = func.now()
        await self.s.flush()
        await self.s.refresh(purchase)
        return (await self.build(user, [purchase]))[0]

    # ---------- building ----------

    def _presign(self, keys: list[str]) -> list[str]:
        return [
            self.s3_public.generate_presigned_url(
                "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=VIEW_URL_TTL
            )
            for key in keys
        ]

    async def build(self, user: User, purchases: list[ProofPurchase]) -> list[ProofPurchaseOut]:
        """The purchases with their live files, a fixed number of queries for the whole page."""
        if not purchases:
            return []
        ids = [p.id for p in purchases]
        files = list(
            await self.s.scalars(
                select(ProofFile)
                .where(ProofFile.purchase_id.in_(ids), ProofFile.removed_at.is_(None))
                .order_by(ProofFile.created_at, ProofFile.id)
            )
        )
        evidence_ids = [f.evidence_id for f in files]
        evidence = {
            e.id: e
            for e in await self.s.scalars(select(Evidence).where(Evidence.id.in_(evidence_ids)))
        }
        on_tickets = await ticket_files(self.s, evidence_ids)
        entry_ids = {e.entry_id for e in evidence.values() if e.entry_id is not None}
        claims = {
            entry_id: (claim_id, case)
            for entry_id, claim_id, case in (
                await self.s.execute(
                    select(ClaimEntry.id, Claim.id, Claim.case_number)
                    .join(Claim, Claim.id == ClaimEntry.claim_id)
                    .where(ClaimEntry.id.in_(entry_ids))
                )
            ).all()
        }
        rating_ids = {f.rating_id for f in files if f.rating_id is not None}
        ratings = {
            r.id: r
            for r in await self.s.scalars(select(StoreRating).where(StoreRating.id.in_(rating_ids)))
        }
        recordings = {
            c.evidence_id: c
            for c in await self.s.scalars(
                select(CaptureSession).where(
                    CaptureSession.evidence_id.in_(evidence_ids),
                    CaptureSession.completed_at.is_not(None),
                )
            )
        }
        grace = await int_setting(self.s, "proof_recording_grace_seconds")
        order_ids = [p.order_id for p in purchases if p.order_id is not None]
        orders = {
            o.id: o for o in await self.s.scalars(select(Order).where(Order.id.in_(order_ids)))
        }
        profile_ids = [p.store_profile_id for p in purchases if p.store_profile_id is not None]
        lines = await store_lines(self.s, profile_ids)
        profiles = {
            p.id: p
            for p in await self.s.scalars(select(Profile).where(Profile.id.in_(profile_ids)))
        }
        live = [evidence[f.evidence_id] for f in files if f.evidence_id in evidence]
        urls = dict(
            zip(
                [e.id for e in live],
                await asyncio.to_thread(self._presign, [e.storage_key for e in live]),
                strict=True,
            )
        )
        files_max = await int_setting(self.s, "proof_files_per_purchase")
        side_of = {p.id: p.side for p in purchases}

        def file_out(f: ProofFile) -> KeptFileOut | None:
            ev = evidence.get(f.evidence_id)
            if ev is None or ev.status != "uploaded":
                return None
            claim = claims.get(ev.entry_id) if ev.entry_id is not None else None
            rating = ratings.get(f.rating_id) if f.rating_id is not None else None
            cs = recordings.get(ev.id)
            recording = None
            if cs is not None:
                seen = video_evidence.summary(ev)
                stopped = cs.stopped_at or cs.started_at
                recording = ProofRecordingOut(
                    purpose=cs.purpose,
                    started_at=cs.started_at,
                    stopped_at=cs.stopped_at,
                    seconds=round(rules.window_seconds(cs.started_at, stopped), 1),
                    sha256=cs.sha256.hex() if cs.sha256 else None,
                    fits=rules.fits_window(
                        (seen or {}).get("duration_seconds"), cs.started_at, stopped, grace
                    ),
                )
            return KeptFileOut(
                id=f.id,
                purchase_id=f.purchase_id,
                side=side_of[f.purchase_id],  # type: ignore[arg-type]
                evidence=EvidenceOut.of(ev, user.id),
                view_url=urls.get(ev.id),
                kept_at=f.created_at,
                captured_in_app=ev.captured_in_app,
                usable=attachable(ev, on_tickets),
                in_claim=ProofClaimRefOut(claim_id=claim[0], case_number=claim[1])
                if claim
                else None,
                rating=ProofRatingRefOut(id=rating.id, status=rating.status) if rating else None,
                recording=recording,
            )

        by_purchase: dict[uuid.UUID, list[KeptFileOut]] = {}
        for f in files:
            built = file_out(f)
            if built is not None:
                by_purchase.setdefault(f.purchase_id, []).append(built)

        def store_out(p: ProofPurchase) -> ProofStoreOut | None:
            if p.store_profile_id is not None and p.store_profile_id in lines:
                line = lines[p.store_profile_id]
                profile = profiles.get(p.store_profile_id)
                return ProofStoreOut(
                    profile_id=line.profile_id,
                    name=line.name,
                    slug=line.slug,
                    url=profile.url if profile else None,
                    platform=profile.platform_code if profile else None,
                )
            if p.store_url:
                return ProofStoreOut(
                    profile_id=None, name=p.store_url, slug=None, url=p.store_url, platform=None
                )
            return None

        out = []
        for p in purchases:
            order = orders.get(p.order_id) if p.order_id is not None else None
            out.append(
                ProofPurchaseOut(
                    id=p.id,
                    side=p.side,  # type: ignore[arg-type]
                    order=ProofOrderOut(
                        id=order.id,
                        reference=order.reference,
                        source=order.source,  # type: ignore[arg-type]
                        status=order.status,
                    )
                    if order
                    else None,
                    store=store_out(p),
                    store_url=p.store_url,
                    purchased_on=p.purchased_on,
                    label=p.label,
                    note=p.note,
                    files=by_purchase.get(p.id, []),
                    files_max=files_max,
                    created_at=p.created_at,
                    updated_at=p.updated_at,
                )
            )
        return out
