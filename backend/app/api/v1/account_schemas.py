"""Request and response models of the account and its security (build map 8b, ACC-3 and ACC-6).

Everything here is the signed-in person's own: her full name, e-mail and phone are private (herself
and staff), so they appear only in her own settings. No token, hash or address of a device is ever
in a response: a device is named by browser and system.
"""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

# ---------- the settings page ----------


class SettingsProtectionOut(BaseModel):
    """ "Compte protégé 3 sur 4": four facts of her own account (not the trust score)."""

    phone: bool = Field(description="always true: an account exists only after the SMS code")
    email: bool = Field(description="the e-mail address is confirmed")
    password: bool = Field(description="a password is set")
    alert: bool = Field(description="the alert on a new sign-in is on")
    score: int = Field(description="how many of the four are true", ge=0, le=4)


class MySettingsOut(BaseModel):
    nickname: str | None = Field(description="the public name; null for an account made before it")
    nickname_change_after: datetime | None = Field(
        description="when the nickname can change again; null = now"
    )
    full_name: str | None = Field(description="private: only herself and staff")
    email: str | None = Field(description="private: only herself and staff")
    email_verified: bool
    phone: str = Field(description="her own number, E.164 (never shown to anyone else)")
    password_set: bool
    password_changed_at: datetime | None
    language: Literal["ar", "fr", "en"]
    created_at: datetime
    protection: SettingsProtectionOut


class MySettingsPatchIn(BaseModel):
    """Send only what changes."""

    full_name: str | None = Field(
        default=None, min_length=1, max_length=200, description="2 to 80 characters once cleaned"
    )
    language: Literal["ar", "fr", "en"] | None = None
    nickname: str | None = Field(
        default=None,
        min_length=1,
        max_length=40,
        description="3-20 characters, a-z 0-9 . _ (stored lowercase), unique; no phone number, "
        "label word or reserved name; changes once every `nickname_change_days`",
    )


# ---------- e-mail ----------


class EmailChangeStartIn(BaseModel):
    email: str = Field(min_length=3, max_length=254, description="the new address")


class EmailChangeStartOut(BaseModel):
    sent: bool = True


class EmailChangeConfirmIn(BaseModel):
    """The link's token or the 6-digit code of the same e-mail: one of the two."""

    token: str | None = Field(
        default=None, min_length=16, max_length=128, description="the token of the e-mail's link"
    )
    code: str | None = Field(
        default=None,
        min_length=6,
        max_length=12,  # digits of any script, spaces allowed: the service reads them as one
        description="the 6-digit code of the e-mail",
        examples=["482913"],
    )

    @model_validator(mode="after")
    def _one_of_the_two(self) -> "EmailChangeConfirmIn":
        if (self.token is None) == (self.code is None):
            raise ValueError("send the token or the code, not both and not none")
        return self


class EmailChangeConfirmOut(BaseModel):
    email: str = Field(description="the new address, now the account's")
    email_verified: bool = True
    native_store_verified: bool = Field(
        description="the account's store born on TrustLinkTN is verified (by this confirmation, "
        "or before)"
    )


# ---------- phone ----------


class PhoneChangeStartIn(BaseModel):
    phone: str = Field(
        min_length=6,
        max_length=32,
        description="the new Tunisian number, any usual writing",
        examples=["+216 22 555 666"],
    )


class PhoneChangeStartOut(BaseModel):
    challenge_id: uuid.UUID
    expires_at: datetime


class PhoneChangeVerifyIn(BaseModel):
    challenge_id: uuid.UUID
    code: str = Field(pattern=r"^\d{6}$", description="the 6-digit code sent to the NEW number")


class PhoneChangeVerifyOut(BaseModel):
    phone: str = Field(description="the new number, E.164: now the account's")


# ---------- password ----------


class PasswordChangeIn(BaseModel):
    current: str | None = Field(
        default=None,
        max_length=256,
        description="the password now; may be left out only while the account has none",
    )
    new: str = Field(min_length=1, max_length=256)


class PasswordChangeOut(BaseModel):
    changed: bool = True
    other_sessions_revoked: int = Field(description="devices signed out by the change")


# ---------- sessions and the sign-in alert ----------


class SessionDeviceOut(BaseModel):
    platform: Literal["web", "android", "ios", "other"]
    browser: str | None = Field(description="Chrome, Firefox, Safari, Edge...; null = unknown")
    system: str | None = Field(description="Windows, macOS, Android, iOS, Linux...; null = unknown")


class MySessionOut(BaseModel):
    id: uuid.UUID = Field(
        description="the sign-in: stays the same while its token rotates; "
        "`DELETE /me/sessions/{id}`"
    )
    device: SessionDeviceOut
    first_seen: datetime
    last_used_at: datetime
    current: bool = Field(description="the device making this request")


class MySessionsOut(BaseModel):
    items: list[MySessionOut] = Field(description="the current device first, then the latest used")
    alert_new_sign_in: bool = Field(description="the alert on a new sign-in is on")


class OtherSessionsRevokedOut(BaseModel):
    revoked: int = Field(description="devices signed out")


class SecurityChoicesIn(BaseModel):
    alert_new_sign_in: bool


class SecurityChoicesOut(BaseModel):
    alert_new_sign_in: bool
