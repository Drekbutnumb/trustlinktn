"""What a saved address hides: the street address, the name on the parcel and a second number for
the delivery person, encrypted together (`user_addresses.details_encrypted`, AES-GCM, aad
"user_address"; the same JSON shape as an order's delivery, `market_orders/contact.py`). The
governorate and the city stay readable (the delivery fee needs them)."""

import json
from typing import Any

from app.core.crypto import IdentifierCrypto

ADDRESS_AAD = "user_address"
FIELDS = ("address", "recipient", "phone2")


def encrypt_details(
    crypto: IdentifierCrypto, *, address: str, recipient: str, phone2: str | None
) -> bytes:
    data = {"address": address, "recipient": recipient, "phone2": phone2}
    return crypto.encrypt(json.dumps(data, ensure_ascii=False), aad=ADDRESS_AAD)


def decrypt_details(crypto: IdentifierCrypto, blob: bytes) -> dict[str, Any]:
    """{"address", "recipient", "phone2"} (phone2 may be None)."""
    data = json.loads(crypto.decrypt(blob, aad=ADDRESS_AAD))
    return {key: data.get(key) for key in FIELDS}
