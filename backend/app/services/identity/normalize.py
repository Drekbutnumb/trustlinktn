"""Turn raw user input into one canonical value per identifier type.

Same real-world thing -> same string -> same HMAC. Anything not canonical here
breaks lookup, so every rule is tested.
"""

import re
import unicodedata
from dataclasses import dataclass

import phonenumbers

from app.core.errors import ValidationFailedError

DEFAULT_REGION = "TN"

# Arabic-Indic (U+0660..) and Extended/Persian (U+06F0..) digits -> ASCII.
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "0123456789" * 2)

# Wallets whose account id is the holder's phone number.
PHONE_BASED_WALLETS = {"d17", "flouci"}


class NormalizationError(ValidationFailedError):
    """Input can't be turned into a valid identifier. Message is safe to show."""

    code = "invalid_identifier"


@dataclass(frozen=True)
class Normalized:
    type_code: str
    value: str  # canonical, fed to HMAC and encrypted
    display: str  # masked, safe to show
    # For wallets tied to a phone number: that phone, so both can be linked.
    linked_phone: str | None = None


def normalize_phone(raw: str, region: str = DEFAULT_REGION) -> str:
    """Any common format -> E.164 (+216XXXXXXXX). Tunisia is the default region."""
    text = raw.translate(_DIGITS).strip()
    if text.startswith("00"):
        text = "+" + text[2:]
    try:
        number = phonenumbers.parse(text, region)
    except phonenumbers.NumberParseException as exc:
        raise NormalizationError("not a phone number") from exc
    if not phonenumbers.is_valid_number(number):
        raise NormalizationError("invalid phone number")
    return phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)


def mask_phone(e164: str) -> str:
    number = phonenumbers.parse(e164)
    national = str(number.national_number)
    return f"+{number.country_code} {'•' * (len(national) - 3)}{national[-3:]}"


def normalize_name(raw: str) -> str:
    """Loose form for similarity suggestions only (never auto-merged)."""
    text = unicodedata.normalize("NFKD", raw)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"[^\w\s]", " ", text.casefold())
    text = " ".join(text.split())
    if not text:
        raise NormalizationError("empty name")
    return text


def mask_name(name: str) -> str:
    return " ".join(part[0] + "•" * (len(part) - 1) for part in name.split())


def normalize_payment_handle(raw: str, provider: str | None) -> Normalized:
    if not provider:
        raise NormalizationError("payment handle needs a provider (e.g. d17, flouci)")
    provider = provider.strip().casefold()
    if not re.fullmatch(r"[a-z0-9_-]{2,32}", provider):
        raise NormalizationError("invalid provider")
    if provider in PHONE_BASED_WALLETS:
        phone = normalize_phone(raw)
        return Normalized(
            type_code="payment_handle",
            value=f"{provider}:{phone}",
            display=f"{provider.upper()} {mask_phone(phone)}",
            linked_phone=phone,
        )
    handle = raw.strip().casefold()
    if not handle:
        raise NormalizationError("empty payment handle")
    return Normalized(
        type_code="payment_handle",
        value=f"{provider}:{handle}",
        display=f"{provider.upper()} •••{handle[-3:]}",
    )


def normalize(type_code: str, raw: str, provider: str | None = None) -> Normalized:
    """Entry point for non-profile types. Profiles go through profile_url.parse_profile_url."""
    match type_code:
        case "phone":
            phone = normalize_phone(raw)
            return Normalized("phone", phone, mask_phone(phone))
        case "payment_handle":
            return normalize_payment_handle(raw, provider)
        case "name":
            name = normalize_name(raw)
            return Normalized("name", name, mask_name(name))
        case "carrier":
            code = raw.strip().lower()
            if not re.fullmatch(r"[a-z0-9_]{2,32}", code):
                raise NormalizationError("unknown delivery company")
            return Normalized("carrier", code, f"delivery company: {code}")
        case _:
            raise NormalizationError(f"unsupported identifier type: {type_code}")
