"""A little world for the tests of hidden accounts, "Mes données" and the account deletion (ACC-7):
members of a community with their nicknames, a post and a reply, and the calls the settings page
makes. People and stores are invented."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.models.community import Community
from app.models.users import User
from tests.db.market_world import next_phone, relax_limits
from tests.signup_flow import SIGNUP_PASSWORD, nickname_for

API = "/api/v1/me"
BASE = "/api/v1"
AUTH = "/api/v1/auth"
PASSWORD = SIGNUP_PASSWORD

__all__ = [
    "API",
    "AUTH",
    "BASE",
    "PASSWORD",
    "Person",
    "code",
    "make_community",
    "make_person",
    "new_post",
    "relax_limits",
    "reply",
    "titles",
]


@dataclass
class Person:
    phone: str
    headers: dict[str, str]
    user_id: uuid.UUID
    nickname: str


def code(r) -> str:
    return r.json()["error"]["code"]


async def make_person(session, signup, phone: str | None = None, *, age_days: int = 30) -> Person:
    """A member (old enough for the community limits)."""
    phone = phone or next_phone()
    headers, user_id = await signup(phone)
    await session.execute(
        update(User)
        .where(User.id == uuid.UUID(user_id))
        .values(created_at=datetime.now(UTC) - timedelta(days=age_days))
    )
    await session.commit()
    return Person(phone, headers, uuid.UUID(user_id), nickname_for(phone))


async def make_community(session, slug: str = "fashion", name: str = "Fashion") -> Community:
    community = Community(slug=slug, name=name)
    session.add(community)
    await session.commit()
    return community


async def new_post(api, who: Person, title="Où acheter des baskets ?", **extra) -> dict:
    body = {"community": "fashion", "title": title, "body": "Des idées ?", **extra}
    r = await api.post(f"{BASE}/posts", json=body, headers=who.headers)
    assert r.status_code == 201, r.text
    return r.json()


async def reply(api, who: Person, post_id, text="Chez moi, à Tunis.", **extra):
    return await api.post(
        f"{BASE}/posts/{post_id}/comments", json={"body": text, **extra}, headers=who.headers
    )


async def titles(api, who: Person, tab="latest") -> list[str]:
    """The titles of the posts her feed shows."""
    r = await api.get(f"{BASE}/feed", params={"tab": tab}, headers=who.headers)
    assert r.status_code == 200, r.text
    return [p["title"] for p in r.json()["items"]]
