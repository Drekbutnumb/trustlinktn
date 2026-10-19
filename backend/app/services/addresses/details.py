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
    data = json.loads(crypto.decrypt(blob, aad=ADDRESS_AAD))
    return {key: data.get(key) for key in FIELDS}
