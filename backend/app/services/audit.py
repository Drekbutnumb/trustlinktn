"""One helper for the append-only audit log (who did what, to what, why)."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import AuditLog


def audit(
    session: AsyncSession,
    actor_id: uuid.UUID | None,
    action: str,
    target_type: str,
    target_id: object,
    detail: dict | None = None,
) -> None:
    session.add(
        AuditLog(
            actor_id=actor_id,
            action=action,
            target_type=target_type,
            target_id=str(target_id),
            detail=detail,
        )
    )
