"""The files part of "Mes données": the other files she uploaded herself (a draft's, a receipt for a
rating, a photo of a parcel, ...) that no dispute entry or ticket of the other parts listed.

The files of her disputes and tickets are listed where they belong (`export_disputes`); this part
lists the rest, so every original she uploaded is in the zip under `files/` and in one list. Only
her own uploads: another person's file is never read here, and a masked copy never goes in.
"""

from typing import Any

from sqlalchemy import select

from app.models.claims import Evidence
from app.services.account_data.export_common import ExportContext


async def files(ctx: ExportContext) -> dict[str, Any]:
    stmt = select(Evidence).where(
        Evidence.uploader_user_id == ctx.user.id,
        Evidence.status == "uploaded",
    )
    if ctx.attached:
        stmt = stmt.where(Evidence.id.not_in(list(ctx.attached)))
    rows = await ctx.entities(
        "other_files.json", stmt.order_by(Evidence.created_at.desc(), Evidence.id.desc())
    )
    return {"other_files.json": [ctx.own_file(ev) for ev in rows]}
