"""Moderator side of video evidence (section 9c, part H): the still frames of a video with their
face suggestions, and the decision on each suggestion.

A suggestion is only a proposal (services/video_evidence.py keeps it in the evidence's facts).
Confirming or rejecting it records the moderator's look; nothing is applied to the video, and
nothing here publishes anything.
"""

import copy
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.claims import Evidence
from app.models.system import AuditLog
from app.models.users import User
from app.services import video_evidence
from app.services.redaction import ensure_no_conflict


async def decide_face(
    session: AsyncSession,
    moderator: User,
    evidence_id: uuid.UUID,
    index: int,
    face_id: uuid.UUID,
    status: str,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Confirm or reject one suggested face of one still frame: (the frame, the face). A moderator
    who is a party to the claim cannot (conflict of interest). Flush, no commit."""
    ev = await session.get(Evidence, evidence_id, with_for_update=True)
    if ev is None or ev.status != "uploaded" or video_evidence.facts_of(ev) is None:
        raise NotFoundError("evidence not found")
    await ensure_no_conflict(session, moderator, ev)
    fields = copy.deepcopy(ev.extracted_fields or {})
    frame = next((k for k in fields["video"].get("keyframes") or [] if k["index"] == index), None)
    if frame is None:
        raise NotFoundError("video frame not found")
    face = next((f for f in frame.get("faces") or [] if f["id"] == str(face_id)), None)
    if face is None:
        raise NotFoundError("face not found")
    face["status"] = status
    face["reviewed_by"] = str(moderator.id)
    face["reviewed_at"] = datetime.now(UTC).isoformat()
    ev.extracted_fields = fields  # a new object: the column is not change-tracked inside
    session.add(
        AuditLog(
            actor_id=moderator.id,
            action="video.face.decide",
            target_type="evidence",
            target_id=str(ev.id),
            detail={"frame_index": index, "face_id": str(face_id), "status": status},
        )
    )
    await session.flush()
    return frame, face
