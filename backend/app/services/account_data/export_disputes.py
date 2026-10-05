"""The disputes part of "Mes données": the disputes she filed (her texts and entries, the list of
her own evidence files with kind and date, the outcomes), the answers she wrote as the reported
side, and her tickets (the thread with the platform).

Never: the other side's identity or texts, a reporter's identity of a claim against her, the number
a seller-to-buyer claim reports (a person's phone), anybody's original evidence (her own files are
listed, not given back), the automatic checks of the evidence pipeline.
"""

import uuid
from collections import defaultdict
from typing import Any

from sqlalchemy import select

from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.commerce import Carrier
from app.models.identity import Identifier, Profile
from app.models.messaging import Ticket, TicketAttachment, TicketMessage
from app.services.account_data.export_common import ExportContext, store_out


async def files(ctx: ExportContext) -> dict[str, Any]:
    return {
        "disputes_filed.json": await _filed(ctx),
        "disputes_answered.json": await _answered(ctx),
        "tickets.json": await _tickets(ctx),
    }


# ---------- the disputes she filed ----------


async def _filed(ctx: ExportContext) -> list[dict[str, Any]]:
    claims = await ctx.entities(
        "disputes_filed.json",
        select(Claim)
        .where(Claim.claimant_user_id == ctx.user.id)
        .order_by(Claim.created_at.desc(), Claim.id.desc()),
    )
    if not claims:
        return []
    ids = [c.id for c in claims]
    entries = await _entries(ctx, ids)
    evidence = await _evidence(ctx, [e.id for rows in entries.values() for e in rows])
    against = await _against(ctx, claims)
    out = []
    for c in claims:
        out.append(
            {
                "case_number": c.case_number,
                "title": c.title,
                "direction": c.direction,
                "claim_type": c.claim_type_code,
                "against": against.get(c.id),
                "incident_date": c.incident_date,
                "amount": c.amount,
                "currency": c.currency,
                "timeline": c.timeline,
                "filed_at": c.created_at,
                "status": c.status,
                "outcome": c.outcome_code,
                "outcome_reason": c.outcome_reason,
                "resolved_at": c.resolved_at,
                "my_entries": [
                    {
                        "type": e.entry_type,
                        "round": e.round,
                        "text": e.text,
                        "written_at": e.created_at,
                        "evidence": evidence.get(e.id, []),
                    }
                    for e in entries.get(c.id, [])
                ],
            }
        )
    return out


async def _entries(ctx: ExportContext, claim_ids: list[uuid.UUID]) -> dict[uuid.UUID, list]:
    """Her own entries of these claims, oldest first (the other side's are not hers to export)."""
    rows = await ctx.entities(
        "disputes_entries",
        select(ClaimEntry)
        .where(ClaimEntry.claim_id.in_(claim_ids), ClaimEntry.author_user_id == ctx.user.id)
        .order_by(ClaimEntry.created_at, ClaimEntry.id),
    )
    out: dict[uuid.UUID, list] = defaultdict(list)
    for entry in rows:
        out[entry.claim_id].append(entry)
    return out


async def _evidence(ctx: ExportContext, entry_ids: list[uuid.UUID]) -> dict[uuid.UUID, list]:
    """The files she attached to these entries: kind, type, size and date (the file itself stays
    where it is: her original is hers, and nobody else's is ever in this export)."""
    if not entry_ids:
        return {}
    rows = await ctx.entities(
        "disputes_evidence",
        select(Evidence)
        .where(
            Evidence.entry_id.in_(entry_ids),
            Evidence.uploader_user_id == ctx.user.id,
            Evidence.status == "uploaded",
        )
        .order_by(Evidence.created_at, Evidence.id),
    )
    out: dict[uuid.UUID, list] = defaultdict(list)
    for ev in rows:
        out[ev.entry_id].append(_file(ev))
    return out


def _file(ev: Evidence) -> dict[str, Any]:
    return {
        "kind": ev.kind_code,
        "mime": ev.mime,
        "size_bytes": ev.size_bytes,
        "uploaded_at": ev.uploaded_at or ev.created_at,
    }


async def _against(ctx: ExportContext, claims: list[Claim]) -> dict[uuid.UUID, dict[str, Any]]:
    """Whom a dispute is about, only when it is public by nature: a store (its public name) or a
    delivery company. A phone number (a buyer, an agent) is never given back."""
    types = dict(
        (
            await ctx.s.execute(
                select(Identifier.id, Identifier.type_code).where(
                    Identifier.id.in_({c.target_identifier_id for c in claims})
                )
            )
        ).all()
    )
    profiles = dict(
        (
            await ctx.s.execute(
                select(Profile.identifier_id, Profile.id).where(
                    Profile.identifier_id.in_(
                        {
                            c.target_identifier_id
                            for c in claims
                            if types.get(c.target_identifier_id) == "profile"
                        }
                    )
                )
            )
        ).all()
    )
    lines = await ctx.stores(list(profiles.values()))
    carriers = {
        code: name
        for code, name in (
            await ctx.s.execute(
                select(Carrier.code, Carrier.name).where(
                    Carrier.code.in_({c.carrier_code for c in claims if c.carrier_code})
                )
            )
        ).all()
    }
    out: dict[uuid.UUID, dict[str, Any]] = {}
    for c in claims:
        if c.carrier_code and c.direction == "to_delivery" and c.carrier_code in carriers:
            out[c.id] = {"delivery_company": carriers[c.carrier_code]}
        elif types.get(c.target_identifier_id) == "profile":
            line = store_out(lines.get(profiles.get(c.target_identifier_id)))
            if line is not None:
                out[c.id] = {"store": line}
    return out


# ---------- the answers she wrote as the reported side ----------


async def _answered(ctx: ExportContext) -> list[dict[str, Any]]:
    entries = await ctx.entities(
        "disputes_answered.json",
        select(ClaimEntry)
        .join(Claim, Claim.id == ClaimEntry.claim_id)
        .where(
            ClaimEntry.author_user_id == ctx.user.id,
            ClaimEntry.role == "respondent",
            Claim.claimant_user_id != ctx.user.id,
        )
        .order_by(ClaimEntry.created_at.desc(), ClaimEntry.id.desc()),
    )
    if not entries:
        return []
    claims = {
        c.id: c
        for c in await ctx.s.scalars(
            select(Claim).where(Claim.id.in_({e.claim_id for e in entries}))
        )
    }
    evidence = await _evidence(ctx, [e.id for e in entries])
    by_claim: dict[uuid.UUID, list] = defaultdict(list)
    for e in sorted(entries, key=lambda e: (e.created_at, e.id)):
        by_claim[e.claim_id].append(e)
    out = []
    for claim_id, rows in by_claim.items():
        c = claims[claim_id]
        out.append(
            {
                "case_number": c.case_number,
                "direction": c.direction,
                "filed_at": c.created_at,
                "status": c.status,
                "outcome": c.outcome_code,
                "outcome_reason": c.outcome_reason,
                "resolved_at": c.resolved_at,
                "my_answers": [
                    {
                        "type": e.entry_type,
                        "round": e.round,
                        "text": e.text,
                        "written_at": e.created_at,
                        "evidence": evidence.get(e.id, []),
                    }
                    for e in rows
                ],
            }
        )
    out.sort(key=lambda x: x["my_answers"][-1]["written_at"], reverse=True)
    return out


# ---------- her tickets ----------


async def _tickets(ctx: ExportContext) -> list[dict[str, Any]]:
    tickets = await ctx.entities(
        "tickets.json",
        select(Ticket)
        .where(Ticket.author_user_id == ctx.user.id)
        .order_by(Ticket.created_at.desc(), Ticket.id.desc()),
    )
    if not tickets:
        return []
    ids = [t.id for t in tickets]
    messages: dict[uuid.UUID, list] = defaultdict(list)
    for m in await ctx.s.scalars(
        select(TicketMessage)
        .where(TicketMessage.ticket_id.in_(ids))
        .order_by(TicketMessage.created_at, TicketMessage.id)
    ):
        messages[m.ticket_id].append(
            {"from": "platform" if m.from_staff else "me", "text": m.body, "at": m.created_at}
        )
    files_of: dict[uuid.UUID, list] = defaultdict(list)
    for ticket_id, ev in (
        await ctx.s.execute(
            select(TicketAttachment.ticket_id, Evidence)
            .join(Evidence, Evidence.id == TicketAttachment.evidence_id)
            .where(TicketAttachment.ticket_id.in_(ids), Evidence.uploader_user_id == ctx.user.id)
            .order_by(Evidence.created_at)
        )
    ).all():
        files_of[ticket_id].append(_file(ev))
    return [
        {
            "number": t.number,
            "subject": t.subject_code,
            "reason": t.reason_code,
            "about": {"type": t.target_type, "link": t.target_url},
            "text": t.body,
            "status": t.status_code,
            "sent_at": t.created_at,
            "handled_at": t.handled_at,
            "messages": messages.get(t.id, []),
            "files": files_of.get(t.id, []),
        }
        for t in tickets
    ]
