"""Helpers for the account and security tests (ACC-3, ACC-6): an account with a device, more
sign-ins of the same account, and the calls the settings page makes."""

import uuid
from dataclasses import dataclass

from tests.signup_flow import SIGNUP_PASSWORD, bearer, nickname_for, signup_flow

API = "/api/v1/me"
AUTH = "/api/v1/auth"
PHONE = "+21622300400"
SECOND_PHONE = "+21622300401"

CHROME_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/126.0.0.0 Safari/537.36"
)
FIREFOX_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0"
CHROME_ANDROID = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/126.0.0.0 Mobile Safari/537.36"
)


def device_key(name: str) -> str:
    return f"account-test-device-{name}".ljust(24, "0")


@dataclass
class Acct:
    """An account and the sign-in the sign-up made (device `laptop`, Chrome on Windows)."""

    phone: str
    user_id: uuid.UUID
    nickname: str
    email: str
    body: dict  # the sign-up's token response

    @property
    def headers(self) -> dict[str, str]:
        return bearer(self.body)


async def make_account(api, sms, phone: str = PHONE, **overrides) -> Acct:
    """Signs the phone up (a buyer, password SIGNUP_PASSWORD, the e-mail unconfirmed) from the
    device `laptop` with a Chrome-on-Windows agent."""
    overrides.setdefault("device_key", device_key("laptop"))
    body = await signup_flow(api, sms, phone, headers={"user-agent": CHROME_WINDOWS}, **overrides)
    nickname = overrides.get("nickname") or nickname_for(phone)
    email = overrides.get("email") or f"{nickname}@example.test"
    return Acct(phone, uuid.UUID(body["user_id"]), nickname, email, body)


async def sign_in_again(
    api, acct: Acct, *, device: str | None = None, agent: str = CHROME_ANDROID, platform="web"
) -> dict:
    """Another sign-in of the same account by password (a new family of sessions). `device`
    names the device key; None sends no key (nothing to recognise it by)."""
    body = {"identifier": acct.phone, "password": SIGNUP_PASSWORD, "platform": platform}
    if device is not None:
        body["device_key"] = device_key(device)
    r = await api.post(f"{AUTH}/login", json=body, headers={"user-agent": agent})
    assert r.status_code == 200, r.text
    return r.json()


async def settings_of(api, headers) -> dict:
    r = await api.get(f"{API}/settings", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def sessions_of(api, headers, agent: str | None = None) -> dict:
    """The sessions list as the account sees it; `agent` is the user agent making the request."""
    sent = {**headers, **({"user-agent": agent} if agent else {})}
    r = await api.get(f"{API}/sessions", headers=sent)
    assert r.status_code == 200, r.text
    return r.json()


def code(r) -> str:
    return r.json()["error"]["code"]
