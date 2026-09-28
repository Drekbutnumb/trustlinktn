"""HMAC (searchable) + AES-256-GCM (reversible) protection for identifier values.

Phone numbers in Tunisia are 8 digits, so a plain hash is brute-forceable in seconds.
HMAC with a secret key isn't, and still lets us look values up by exact match.
"""

import base64
import hashlib
import hmac
import os
from functools import lru_cache

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import get_settings

_FORMAT_VERSION = 1
_NONCE_SIZE = 12


class CryptoError(Exception):
    pass


def _decode_key(b64: str) -> bytes:
    key = base64.b64decode(b64)
    if len(key) != 32:
        raise CryptoError("keys must be 32 bytes (base64)")
    return key


def parse_key_ring(raw: str) -> dict[int, bytes]:
    ring: dict[int, bytes] = {}
    for part in filter(None, (p.strip() for p in raw.split(","))):
        key_id, _, b64 = part.partition(":")
        ring[int(key_id)] = _decode_key(b64)
    return ring


class IdentifierCrypto:
    def __init__(
        self, hmac_key: bytes, hmac_version: int, keys: dict[int, bytes], active_key_id: int
    ):
        if active_key_id not in keys:
            raise CryptoError("active encryption key id not in key ring")
        if not 0 < active_key_id < 256:
            raise CryptoError("key ids must be 1-255")
        self._hmac_key = hmac_key
        self.hmac_version = hmac_version
        self._keys = keys
        self._active = active_key_id

    def hmac(self, type_code: str, normalized: str) -> bytes:
        # Type is part of the input, so the same string under two types never collides.
        msg = f"{type_code}\x00{normalized}".encode()
        return hmac.new(self._hmac_key, msg, hashlib.sha256).digest()

    def encrypt(self, plaintext: str, aad: str) -> bytes:
        nonce = os.urandom(_NONCE_SIZE)
        ct = AESGCM(self._keys[self._active]).encrypt(nonce, plaintext.encode(), aad.encode())
        return bytes([_FORMAT_VERSION, self._active]) + nonce + ct

    def decrypt(self, blob: bytes, aad: str) -> str:
        if len(blob) < 2 + _NONCE_SIZE or blob[0] != _FORMAT_VERSION:
            raise CryptoError("unknown ciphertext format")
        key = self._keys.get(blob[1])
        if key is None:
            raise CryptoError("encryption key no longer available")
        nonce, ct = blob[2 : 2 + _NONCE_SIZE], blob[2 + _NONCE_SIZE :]
        return AESGCM(key).decrypt(nonce, ct, aad.encode()).decode()


@lru_cache
def get_crypto() -> IdentifierCrypto:
    s = get_settings()
    return IdentifierCrypto(
        hmac_key=_decode_key(s.identifier_hmac_key.get_secret_value()),
        hmac_version=s.identifier_hmac_key_version,
        keys=parse_key_ring(s.encryption_keys.get_secret_value()),
        active_key_id=s.encryption_active_key_id,
    )
