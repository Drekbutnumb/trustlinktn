"""Sending one notification to her phones (the "push" channel of the outbox job
"notification.deliver", services/preferences/send.py decides whether it goes at all).

The push says what the messages sent outside the app say: "TrustLinkTN" and the one neutral
sentence of the notification's group (or the kind's own sentence) in her language, never a name,
a phone number, an amount, evidence or a label; `data` carries the page to open (`url`: a path of
the website, e.g. /orders/<id>, that the app routes the same way) and the kind's code. A last check
replaces a sentence that would hold a phone number or a label word (setting `label_words`) by the
plain generic one.

Answers: one ticket per phone. `DeviceNotRegistered` stops that phone's row; a network error, a 429
or a 5xx raises (`PushSendError`: the job runs again).
"""

import logging
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.users import User
from app.services.push.devices import DEVICE_NOT_REGISTERED, live_devices, stop_device
from app.services.push.expo import DEVICE_NOT_REGISTERED as EXPO_DEVICE_NOT_REGISTERED
from app.services.push.expo import ExpoPushClient
from app.services.push.links import NOTIFICATIONS_PATH
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

TITLE = "TrustLinkTN"


async def safe_body(session: AsyncSession, text: str, fallback: str) -> str:
    """The sentence, unless it holds a phone number or a label word: then `fallback`."""
    from app.services.community.filters import find_label_words, find_phone_numbers

    words = [str(w) for w in (await get_setting(session, "label_words") or [])]
    if find_phone_numbers(text) or find_label_words(text, words):
        logger.warning("a push sentence held a number or a label word: the generic one went")
        return fallback
    return text


def message(token: str, body: str, url: str, kind: str, ttl: int) -> dict[str, Any]:
    """One Expo message: the title, the sentence, the page to open."""
    return {
        "to": token,
        "title": TITLE,
        "body": body,
        "data": {"url": url, "kind": kind},
        "ttl": ttl,
        "sound": "default",
        "priority": "high",
    }


async def send_push(
    session: AsyncSession,
    sender: ExpoPushClient,
    user: User,
    *,
    kind: str,
    text: str,
    fallback: str,
    url: str | None,
    now: datetime | None = None,
) -> str:
    """Sends `text` to her live phones. Returns `sent:push` (at least one phone took it),
    `skipped` (push is off, or no phone of hers is signed in) or `not_sent` (Expo refused every
    message). Raises `PushSendError` when it must be tried again. The caller commits."""
    if not await get_setting(session, "push_enabled"):
        return "skipped"
    now = now or datetime.now(UTC)
    devices = await live_devices(session, user.id, now=now)
    if not devices:
        await session.flush()
        return "skipped"
    body = await safe_body(session, text, fallback)
    ttl = int(await get_setting(session, "push_ttl_seconds"))
    tickets = await sender.send(
        [message(d.token, body, url or NOTIFICATIONS_PATH, kind, ttl) for d in devices]
    )
    sent = 0
    for device, ticket in zip(devices, tickets, strict=False):
        if ticket.ok:
            device.last_sent_at = now
            sent += 1
        elif ticket.error == EXPO_DEVICE_NOT_REGISTERED:
            stop_device(device, DEVICE_NOT_REGISTERED, now)
        else:
            logger.warning(
                "push %s to a phone of account %s refused: %s", kind, user.id, ticket.error
            )
    await session.flush()
    return "sent:push" if sent else "not_sent"
