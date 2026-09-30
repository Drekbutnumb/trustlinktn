import pytest

from app.core.errors import ValidationFailedError
from app.services.passwords import (
    check_password,
    common_passwords,
    hash_password,
    hash_password_async,
    needs_rehash,
    verify_password,
    verify_password_async,
)

PHONE = "+21622123456"


def code_of(password: str, **kwargs) -> str | None:
    try:
        check_password(password, 8, **kwargs)
    except ValidationFailedError as exc:
        return exc.code
    return None


def test_hash_is_argon2id_and_verifies():
    h = hash_password("quiet-Harbor-lamp-73")
    assert h.startswith("$argon2id$")
    assert "quiet-Harbor-lamp-73" not in h
    assert verify_password(h, "quiet-Harbor-lamp-73")
    assert not verify_password(h, "quiet-harbor-lamp-73")
    assert not needs_rehash(h)
    assert hash_password("same") != hash_password("same")  # salted


def test_missing_or_broken_hash_never_matches():
    assert not verify_password(None, "anything")
    assert not verify_password("", "anything")
    assert not verify_password("not-a-hash", "anything")


async def test_async_helpers():
    h = await hash_password_async("quiet-Harbor-lamp-73")
    assert await verify_password_async(h, "quiet-Harbor-lamp-73")
    assert not await verify_password_async(h, "wrong")


def test_list_holds_local_favourites():
    common = common_passwords()
    assert len(common) >= 300
    for pw in ("123456789", "azerty123", "tunisie123", "motdepasse", "nhebek", "esperance"):
        assert pw in common


@pytest.mark.parametrize(
    ("password", "code"),
    [
        ("short1!", "password_too_short"),
        ("azerty123", "password_too_common"),
        ("AZERTY123", "password_too_common"),  # case doesn't help
        ("Tunisie123", "password_too_common"),
        ("aaaaaaaaaa", "password_too_common"),
        ("abababababab", "password_too_common"),
        ("x" * 129, "password_too_long"),
        ("quiet-Harbor-lamp-73", None),
    ],
)
def test_strength_rules(password, code):
    assert code_of(password) == code


def test_min_length_is_the_setting_value():
    with pytest.raises(ValidationFailedError) as exc:
        check_password("quiet-Harbor", 14)
    assert exc.value.code == "password_too_short"
    check_password("quiet-Harbor", 12)


def test_personal_data_refused():
    kw = {"nickname": "amira.shop", "phone_e164": PHONE}
    assert code_of("Amira.Shop-2026!", **kw) == "password_contains_personal"
    assert code_of("amirashop-rocks", **kw) == "password_contains_personal"
    assert code_of("my-22123456-pass", **kw) == "password_contains_personal"
    assert code_of("my-22 12 34 56-x", **kw) == "password_contains_personal"
    assert code_of("quiet-Harbor-lamp-73", **kw) is None
