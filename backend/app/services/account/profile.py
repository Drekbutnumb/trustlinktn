"""The settings page's account section: what she reads (`GET /me/settings`) and the changes that
need no code (`PATCH /me/settings`: full name, language, nickname).

The nickname is the public name; it follows the sign-up's rules (3-20 characters, unique, no label
word or phone number: services/nicknames.py) and changes once every `nickname_change_days`
(`409 nickname_too_soon {next_at}`). Full name, e-mail and phone are private: they are decrypted
here for her own page only. "Compte protégé 3 sur 4" counts four facts of her own account.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.account_schemas import MySettingsOut, SettingsProtectionOut
from app.core.crypto import IdentifierCrypto
from app.core.errors import ValidationFailedError
from app.models.identity import Identifier
from app.models.users import User
from app.services.account.alerts import alert_enabled
from app.services.claims import ConflictError
from app.services.nicknames import check_nickname, normalize_nickname
from app.services.settings import get_setting
from app.services.signup import (
    FULL_NAME_AAD,
    decrypt_full_name,
    normalize_full_name,
    user_email,
)


class NicknameTooSoonError(ConflictError):
    code = "nickname_too_soon"

    def __init__(self, next_at: datetime):
        super().__init__("your nickname changed recently, try again later")
        self.extra = {"next_at": next_at.isoformat()}


async def own_phone(s: AsyncSession, crypto: IdentifierCrypto, user: User) -> str:
    """Her own number in E.164 (for her own settings and her own password rule only)."""
    ident = await s.get_one(Identifier, user.phone_identifier_id)
    return crypto.decrypt(ident.value_encrypted, aad=ident.type_code)


class AccountProfileService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    async def next_nickname_change(self, user: User) -> datetime | None:
        """When the nickname can change again; None = now."""
        if user.nickname_changed_at is None:
            return None
        days = int(await get_setting(self.s, "nickname_change_days"))
        after = user.nickname_changed_at + timedelta(days=days)
        return after if after > datetime.now(UTC) else None

    async def view(self, user: User) -> MySettingsOut:
        alert = await alert_enabled(self.s, user)
        has_email = user.email_encrypted is not None
        protection = SettingsProtectionOut(
            phone=True,
            email=has_email and user.email_verified_at is not None,
            password=user.password_hash is not None,
            alert=alert,
            score=0,
        )
        protection.score = sum((protection.phone, protection.email, protection.password, alert))
        return MySettingsOut(
            nickname=user.nickname,
            nickname_change_after=await self.next_nickname_change(user),
            full_name=decrypt_full_name(self.crypto, user),
            email=user_email(self.crypto, user),
            email_verified=user.email_verified_at is not None,
            phone=await own_phone(self.s, self.crypto, user),
            password_set=user.password_hash is not None,
            password_changed_at=user.password_changed_at,
            language=user.language,
            created_at=user.created_at,
            protection=protection,
        )

    async def update(
        self,
        user: User,
        *,
        full_name: str | None = None,
        language: str | None = None,
        nickname: str | None = None,
    ) -> None:
        """Changes what was sent; everything is checked before anything is written (the caller
        commits). Errors: `422 full_name_invalid`, `409 nickname_too_soon`, `409
        nickname_taken`, `422 nickname_invalid | nickname_reserved | nickname_not_allowed`."""
        new_name = normalize_full_name(full_name) if full_name is not None else None
        new_nickname = None
        if nickname is not None and normalize_nickname(nickname) != user.nickname:
            if (after := await self.next_nickname_change(user)) is not None:
                raise NicknameTooSoonError(after)
            new_nickname = await check_nickname(self.s, nickname)
        if language is not None and language not in ("ar", "fr", "en"):
            raise ValidationFailedError("ar, fr or en", code="language_invalid")

        if new_name is not None:
            user.full_name_encrypted = self.crypto.encrypt(new_name, aad=FULL_NAME_AAD)
        if language is not None:
            user.language = language
        if new_nickname is not None:
            if user.nickname is not None and user.display_name == user.nickname:  # the mirror
                user.display_name = new_nickname
            user.nickname = new_nickname
            user.nickname_changed_at = datetime.now(UTC)
        await self.s.flush()
