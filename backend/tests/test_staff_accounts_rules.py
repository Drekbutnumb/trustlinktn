from app.demo.personas import PERSONAS
from app.demo.staff_accounts import display_name_of
from app.services.settings import DEFAULTS
from app.services.staff_accounts.messages import MESSAGES, code_message


def test_the_code_message_names_the_code_and_the_minutes_in_every_language():
    for language in MESSAGES:
        subject, body = code_message(language, "123456", 10)
        assert "123456" in body and "10" in body and "TrustLinkTN" in subject + body
    assert code_message("xx", "123456", 10) == code_message("fr", "123456", 10)
    assert "for 1 min." in code_message("en", "000000", 0)[1]


def test_the_staff_settings_have_defaults():
    assert DEFAULTS["staff_email_code_ttl_seconds"] == 600
    assert DEFAULTS["staff_email_code_max_attempts"] == 5
    assert DEFAULTS["staff_email_codes_per_hour"] >= 1


def test_staff_personas_have_an_email_and_no_phone():
    staff = [p for p in PERSONAS if p.staff]
    assert [p.key for p in staff] == ["moderator", "moderator2", "admin"]
    assert [p.email for p in staff] == [
        "sana.team@demo.trustlink.test",
        "hedi.team@demo.trustlink.test",
        "nour.team@demo.trustlink.test",
    ]
    assert all(p.phone == "" for p in staff)
    assert all(p.email is None and p.phone for p in PERSONAS if p.role == "user")
    assert display_name_of("sana.team") == "Sana"
