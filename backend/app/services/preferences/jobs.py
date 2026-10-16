"""Worker function of the notifications sent outside the app (added to WorkerSettings)."""

import uuid

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.services import outbox
from app.services.email import get_email_sender
from app.services.messaging import get_notifier

FUNCTIONS: list = []


@outbox.track_failures
async def deliver_notification_job(
    ctx: dict,
    user_id: str,
    kind: str,
    channel: str,
    group: str | None = None,
    audience: str | None = None,
    numbers: dict[str, int] | None = None,
    url: str | None = None,
) -> str:
    """ "notification.deliver": one neutral message on WhatsApp (SMS when WhatsApp cannot), by
    e-mail or to her phones (push), if she still wants it (services/preferences/send.py)."""
    from app.services.preferences.send import deliver
    from app.services.push.expo import get_push_sender

    async with ctx["session_factory"]() as session:
        result = await deliver(
            session,
            get_notifier(),
            get_email_sender(),
            get_crypto(),
            get_settings(),
            user_id=uuid.UUID(user_id),
            kind=kind,
            channel=channel,
            numbers=numbers,
            push_sender=get_push_sender() if channel == "push" else None,
            url=url,
        )
        await session.commit()
        return result


FUNCTIONS.append(deliver_notification_job)
