import os

import pytest
from cryptography.exceptions import InvalidTag

from app.core.crypto import CryptoError, IdentifierCrypto


def make(keys, active, hmac_key=b"h" * 32):
    return IdentifierCrypto(hmac_key=hmac_key, hmac_version=1, keys=keys, active_key_id=active)


K1, K2 = os.urandom(32), os.urandom(32)


def test_hmac_is_deterministic_and_type_bound():
    c = make({1: K1}, 1)
    assert c.hmac("phone", "+21622123456") == c.hmac("phone", "+21622123456")
    assert c.hmac("phone", "+21622123456") != c.hmac("payment_handle", "+21622123456")
    assert c.hmac("phone", "+21622123456") != make({1: K1}, 1, b"x" * 32).hmac(
        "phone", "+21622123456"
    )


def test_encrypt_roundtrip_and_randomized():
    c = make({1: K1}, 1)
    a, b = c.encrypt("+21622123456", "phone"), c.encrypt("+21622123456", "phone")
    assert a != b  # random nonce
    assert b"21622123456" not in a
    assert c.decrypt(a, "phone") == "+21622123456"


def test_wrong_aad_fails():
    c = make({1: K1}, 1)
    with pytest.raises(InvalidTag):
        c.decrypt(c.encrypt("x", "phone"), "name")


def test_key_rotation_keeps_old_rows_readable():
    old = make({1: K1}, 1).encrypt("+21622123456", "phone")
    rotated = make({1: K1, 2: K2}, 2)
    assert rotated.decrypt(old, "phone") == "+21622123456"
    assert rotated.encrypt("y", "phone")[1] == 2


def test_removed_key_is_reported():
    old = make({1: K1}, 1).encrypt("x", "phone")
    with pytest.raises(CryptoError):
        make({2: K2}, 2).decrypt(old, "phone")


def test_active_key_must_exist():
    with pytest.raises(CryptoError):
        make({1: K1}, 3)
