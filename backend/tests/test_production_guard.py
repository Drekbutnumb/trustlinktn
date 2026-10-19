import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI

from app import main
from app.core.config import Settings

SAFE = {
    "app_env": "prod",
    "demo_tools": False,
    "sms_provider": "whatsapp",
    "email_provider": "smtp",
    "cors_origins": "https://trustlink.tn",
    "public_base_url": "https://trustlink.tn",
    "access_token_ttl_minutes": 15,
}


def settings(**changes) -> Settings:
    return Settings(**(SAFE | changes))


def test_a_safe_production_start_has_no_problem():
    assert settings().production_problems() == []
    main.refuse_unsafe_production(settings())


def test_dev_is_never_refused_even_with_demo_settings():
    dev = Settings(app_env="dev", demo_tools=True, access_token_ttl_minutes=120)
    assert dev.production_problems() == []
    main.refuse_unsafe_production(dev)


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"demo_tools": True}, "DEMO_TOOLS is on"),
        ({"sms_provider": "console"}, "SMS_PROVIDER is console"),
        ({"email_provider": "console"}, "EMAIL_PROVIDER is console"),
        ({"cors_origins": "https://trustlink.tn,*"}, "CORS allows *"),
        (
            {"cors_origins": "https://trustlink.tn,http://127.0.0.1:3000"},
            "CORS allows http://127.0.0.1:3000",
        ),
        ({"cors_origins": "http://localhost:8081"}, "CORS allows http://localhost:8081"),
        ({"public_base_url": "http://127.0.0.1:3000"}, "CORS allows http://127.0.0.1:3000"),
        ({"access_token_ttl_minutes": 120}, "ACCESS_TOKEN_TTL_MINUTES is 120 (at most 15)"),
    ],
)
def test_each_unsafe_setting_is_named(changes, expected):
    problems = settings(**changes).production_problems()
    assert expected in problems
    with pytest.raises(main.UnsafeProductionSettingsError, match="APP_ENV=prod refuses to start"):
        main.refuse_unsafe_production(settings(**changes))


def test_the_ceiling_is_configuration():
    assert (
        settings(
            access_token_ttl_minutes=30, prod_max_access_token_ttl_minutes=30
        ).production_problems()
        == []
    )


async def test_the_api_does_not_start_with_demo_settings_in_production(monkeypatch):
    unsafe = settings(demo_tools=True, access_token_ttl_minutes=120)
    monkeypatch.setattr(main, "get_settings", lambda: unsafe)
    app = FastAPI(lifespan=main.lifespan)
    with pytest.raises(main.UnsafeProductionSettingsError) as caught:
        async with LifespanManager(app):
            pass
    assert "DEMO_TOOLS is on" in str(caught.value)
    assert "ACCESS_TOKEN_TTL_MINUTES is 120" in str(caught.value)
