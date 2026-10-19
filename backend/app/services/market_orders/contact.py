import json
from typing import Any

from app.core.crypto import IdentifierCrypto

ORDER_DELIVERY_AAD = "order_delivery"
FIELDS = ("address", "recipient", "phone2")


def encrypt_contact(
    crypto: IdentifierCrypto, *, address: str | None, recipient: str | None, phone2: str | None
) -> bytes:
    data = {"address": address, "recipient": recipient, "phone2": phone2}
    return crypto.encrypt(json.dumps(data, ensure_ascii=False), aad=ORDER_DELIVERY_AAD)


def decrypt_contact(crypto: IdentifierCrypto, blob: bytes | None) -> dict[str, Any]:
    empty: dict[str, Any] = dict.fromkeys(FIELDS)
    if not blob:
        return empty
    data = json.loads(crypto.decrypt(blob, aad=ORDER_DELIVERY_AAD))
    return {**empty, **{k: data.get(k) for k in FIELDS}}
