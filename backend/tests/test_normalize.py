import pytest

from app.services.identity.normalize import (
    NormalizationError,
    mask_phone,
    normalize,
    normalize_name,
    normalize_phone,
)


@pytest.mark.parametrize(
    "raw",
    [
        "22123456",
        "22 123 456",
        "22-123-456",
        "+216 22 123 456",
        "0021622123456",
        "00216 22 123 456",
        "(+216) 22.123.456",
        "٢٢١٢٣٤٥٦",  # Arabic-Indic digits
        "۲۲۱۲۳۴۵۶",  # Extended Arabic-Indic digits
    ],
)
def test_phone_formats_normalize_to_same_e164(raw):
    assert normalize_phone(raw) == "+21622123456"


@pytest.mark.parametrize("raw", ["98765432", "55123456", "40123456", "71123456"])
def test_valid_tunisian_ranges(raw):
    assert normalize_phone(raw) == f"+216{raw}"


def test_foreign_number_kept_in_its_country():
    assert normalize_phone("+33 6 12 34 56 78") == "+33612345678"


@pytest.mark.parametrize("raw", ["123", "11111111", "12345678", "", "abc", "+216 1234"])
def test_invalid_phones_rejected(raw):
    with pytest.raises(NormalizationError):
        normalize_phone(raw)


def test_mask_phone_hides_all_but_last_three():
    assert mask_phone("+21622123456") == "+216 •••••456"


def test_name_normalization():
    assert normalize_name("  Ahmed   BEN Ali!! ") == "ahmed ben ali"
    assert normalize_name("Hédi Chérif") == "hedi cherif"
    assert normalize_name("محمد  علي") == "محمد علي"
    with pytest.raises(NormalizationError):
        normalize_name(" !! ")


def test_phone_based_wallet_links_to_phone():
    n = normalize("payment_handle", "22 123 456", provider="D17")
    assert n.value == "d17:+21622123456"
    assert n.linked_phone == "+21622123456"
    assert "456" in n.display and "22123" not in n.display


def test_other_wallet_is_not_a_phone():
    n = normalize("payment_handle", "MyShop.TN", provider="paypal")
    assert n.value == "paypal:myshop.tn"
    assert n.linked_phone is None


def test_payment_handle_needs_provider():
    with pytest.raises(NormalizationError):
        normalize("payment_handle", "22123456")


@pytest.mark.parametrize("type_code", ["rib", "image_hash", "email"])
def test_unsupported_types_rejected(type_code):
    with pytest.raises(NormalizationError):
        normalize(type_code, "x")
