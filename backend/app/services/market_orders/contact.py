"""What a buyer gives for one order: the address, the name on the parcel, a second number for the
courier. Stored encrypted (`orders.delivery_encrypted`, AES-GCM like the account's e-mail, aad
"order_delivery"), read in clear by the buyer, and by the store of that order only through the
logged contact display. The buyer's confirmed phone is not in it (it is the order's
`buyer_identifier_id`)."""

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
    """{"address", "recipient", "phone2"} (each may be None; all None for a pickup or an order
    without contact data)."""
    empty: dict[str, Any] = dict.fromkeys(FIELDS)
    if not blob:
        return empty
    data = json.loads(crypto.decrypt(blob, aad=ORDER_DELIVERY_AAD))
    return {**empty, **{k: data.get(k) for k in FIELDS}}
