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
