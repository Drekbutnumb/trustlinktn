import logging
import uuid
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import IdentifierCrypto
from app.models.identity import Identifier
from app.models.users import User
from app.services.email import EmailSender, decrypt_email
from app.services.messaging import Notifier
from app.services.preferences.delivery import Plan, enqueue_external, plan_for
from app.services.preferences.groups import catalog, sentence
from app.services.push.expo import ExpoPushClient, get_push_sender
from app.services.push.send import send_push
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

LOCALE_PREFIX = {"fr": "", "ar": "/ar", "en": "/en"}
NOTIFICATIONS_PATH = "/notifications"


def notice_texts(
    kind: str,
    plan: Plan,
    language: str,
    base_url: str,
    numbers: dict[str, int] | None = None,
) -> tuple[str, str, str, str]:
    cat = catalog()
    fixed = cat.fixed.get(kind)
    if fixed is not None:
        texts = fixed.text
    else:
        texts = plan.group.sentences(kind) if plan.group else cat.generic
    text = sentence(texts, language)
    if plan.group is not None and (fields := plan.group.numbers_of(kind)):
        if fields <= set(numbers or {}):
            text = text.format_map({k: int(v) for k, v in (numbers or {}).items()})
        else:
            text = sentence(plan.group.text, language)
    frame = cat.frame.get(language) or cat.frame["fr"]
    link = f"{base_url.rstrip('/')}{LOCALE_PREFIX.get(language, '')}{NOTIFICATIONS_PATH}"
    return (
        text,
        frame["sms"].format(text=text),
        frame["subject"].format(text=text),
        frame["body"].format(text=text, link=link),
    )


async def deliver(
    session: AsyncSession,
    notifier: Notifier,
    email_sender: EmailSender,
    crypto: IdentifierCrypto,
    settings: Settings,
    *,
    user_id: uuid.UUID,
    kind: str,
    channel: str,
    now: datetime | None = None,
    numbers: dict[str, int] | None = None,
    push_sender: ExpoPushClient | None = None,
    url: str | None = None,
) -> str:
    user = await session.get(User, user_id)
    if user is None or user.status == "deleted":
        return "skipped"
    plan = await plan_for(session, user_id, kind, own_sender=True, now=now)
    if channel not in plan.external:
        return "skipped"
    if plan.run_after is not None:
        enqueue_external(session, user_id, kind, plan, (channel,), numbers=numbers, url=url)
        return "held"
    text, sms_text, subject, body = notice_texts(
        kind, plan, user.language, settings.public_base_url, numbers
    )
    if channel == "push":
        return await send_push(
            session,
            push_sender or get_push_sender(),
            user,
            kind=kind,
            text=text,
            fallback=sentence(catalog().generic, user.language),
            url=url,
            now=now,
        )
    if channel == "email":
        if user.email_encrypted is None:
            return "skipped"
        await email_sender.send(decrypt_email(crypto, user.email_encrypted), subject, body)
        return "sent:email"
    if user.phone_identifier_id is None:
        return "skipped"
    phone = await session.get_one(Identifier, user.phone_identifier_id)
    delivery = await notifier.notice(
        crypto.decrypt(phone.value_encrypted, aad=phone.type_code),
        text,
        sms_text,
        lang=user.language,
        sms_fallback=bool(await get_setting(session, "notification_sms_fallback")),
    )
    if not delivery.ok:
        logger.warning("notice %s to account %s not sent: %s", kind, user_id, delivery.detail)
        return "not_sent"
    return f"sent:{delivery.channel}"
