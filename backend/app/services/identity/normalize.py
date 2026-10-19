import re
import unicodedata
from dataclasses import dataclass

import phonenumbers

from app.core.errors import ValidationFailedError

DEFAULT_REGION = "TN"

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "0123456789" * 2)

PHONE_BASED_WALLETS = {"d17", "flouci"}


class NormalizationError(ValidationFailedError):
    code = "invalid_identifier"


@dataclass(frozen=True)
class Normalized:
    type_code: str
    value: str
    display: str
    linked_phone: str | None = None


def normalize_phone(raw: str, region: str = DEFAULT_REGION) -> str:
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
