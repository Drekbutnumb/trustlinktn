import pytest

from app.core.errors import ValidationFailedError
from app.services.nicknames import nickname_problem, normalize_nickname
from app.services.settings import DEFAULTS
from app.services.signup import normalize_full_name, validate_email

RESERVED = DEFAULTS["nickname_reserved"]
WORDS = DEFAULTS["label_words"]


def problem(raw: str) -> str | None:
    found = nickname_problem(normalize_nickname(raw), RESERVED, WORDS)
    return found[0] if found else None


@pytest.mark.parametrize(
    ("raw", "code"),
    [
        ("amira.shop", None),
        ("  Amira_Shop ", None),  # stored lowercase, trimmed
        ("sami2024", None),
        ("liar.no", "nickname_not_allowed"),  # a label word as a word
        ("familiar", None),  # short label words only as words
        ("ab", "nickname_invalid"),
        ("a" * 21, "nickname_invalid"),
        ("amira shop", "nickname_invalid"),
        ("amira-shop", "nickname_invalid"),
        ("amîra", "nickname_invalid"),
        ("admin", "nickname_reserved"),
        ("admin_tn", "nickname_reserved"),  # reserved prefix
        ("ad.min", "nickname_reserved"),  # separators don't dodge it
        ("TrustLinkTN", "nickname_reserved"),
        ("support.team", "nickname_reserved"),
        ("22123456", "nickname_not_allowed"),  # a phone number
        ("amira22123456", "nickname_not_allowed"),
        ("scammer_tn", "nickname_not_allowed"),
        ("tunisiascammer", "nickname_not_allowed"),  # glued label word
        ("arnaqueur.tn", "nickname_not_allowed"),
        ("nassab", "nickname_not_allowed"),
    ],
)
def test_nickname_rules(raw, code):
    assert problem(raw) == code


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (" Amira@Example.TN ", "amira@example.tn"),
        ("sami.b+shop@gmail.com", "sami.b+shop@gmail.com"),
        ("x@mail.example.test", "x@mail.example.test"),
    ],
)
def test_email_normalized(raw, expected):
    assert validate_email(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "amira",
        "amira@",
        "@example.tn",
        "amira@example",
        "a b@example.tn",
        "a..b@example.tn",
        ".a@example.tn",
        "a@-example.tn",
        "a@example.t",
    ],
)
def test_email_invalid(raw):
    with pytest.raises(ValidationFailedError) as exc:
        validate_email(raw)
    assert exc.value.code == "email_invalid"


def test_full_name_collapses_spaces_and_checks_length():
    assert normalize_full_name("  Amira   Ben  Salah ") == "Amira Ben Salah"
    with pytest.raises(ValidationFailedError) as exc:
        normalize_full_name("  a  ")
    assert exc.value.code == "full_name_invalid"
