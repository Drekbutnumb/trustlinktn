import itertools
import json
import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import func, select, text, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.claims import Claim, ClaimEntry, ClaimResolution
from app.models.community import Comment, ContentReport, Post
from app.models.images import Notification
from app.models.ownership import OwnershipPeriod
from app.models.system import AuditLog, Setting
from app.models.users import User
from app.services.community.filters import find_label_words, find_phone_numbers
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.settings import DEFAULTS
from app.services.trust_score import TrustScoreService
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids, expect_db_error
from tests.db.test_commerce import SCORES, order_body, token_of
from tests.db.test_moderation import approve as moderator_approves
from tests.db.test_threads import reply
from tests.signup_flow import signup_flow

API = "/api/v1"
TODAY = date.today().isoformat()

OWNER = "98765432"
BUYER = "22111111"
BUYER_B = "22444222"
SELLER = "97000333"
REPORTED_BUYER = "23000444"
AGENT = "55999555"
OTHER_STORE = "55123666"
STRANGER = "23456777"
MOD = "22000888"
ADMIN = "22000999"
WORLD_PHONES = [
    OWNER,
    BUYER,
    BUYER_B,
    SELLER,
    REPORTED_BUYER,
    AGENT,
    OTHER_STORE,
    STRANGER,
    MOD,
    ADMIN,
]
REPORTED_STORE = "https://www.facebook.com/reported.shop.tn"

DEMO_TOOLS = "/api/v1/dev/"
STAFF_PREFIXES = ("/api/v1/moderation/", "/api/v1/admin/", "/api/v1/ai/admin/")
INTERNAL_PREFIX = "/api/v1/internal/"


_SEP = rf"[\s.\-{chr(0xA0)}]?"


def phone_pattern(phones: list[str]) -> re.Pattern:
    alternatives = "|".join(_SEP.join(p) for p in phones)
    prefix = rf"(?:(?:\+|00)?216{_SEP})?"
    return re.compile(rf"(?<!\d){prefix}(?:{alternatives})(?!\d)")


KNOWN_PHONES = phone_pattern(WORLD_PHONES)
ANY_TN_NUMBER = re.compile(
    rf"(?<!\d)(?:(?:\+|00)216{_SEP}|216)[2-9]\d{_SEP}\d{{3}}{_SEP}\d{{3}}(?!\d)"
)

LABEL_WORDS = list(DEFAULTS["label_words"])
LABEL_SKIP_KEYS = {"label_words", "label_words_found"}
ALLOWED_CODES = {"scam_ad"}


def strings(obj: Any, path: str = "$", key: str | None = None):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from strings(v, f"{path}.{k}", k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from strings(v, f"{path}[{i}]", key)
    elif isinstance(obj, str):
        yield path, key, obj


def phone_leaks(raw: str, data: Any = None, known: re.Pattern = KNOWN_PHONES) -> list[str]:
    found = [m.group(0) for m in known.finditer(raw)]
    found += [m.group(0) for m in ANY_TN_NUMBER.finditer(raw)]
    for _, _, s in strings(data):
        if " " in s and not s.startswith(("http://", "https://")):
            found += [s[a:b] for a, b in find_phone_numbers(s)]
    return found


def label_hits(data: Any, echo: tuple[str, ...] = ()) -> list[tuple[str, str, list[str]]]:
    hits = []
    for path, key, s in strings(data):
        if key in LABEL_SKIP_KEYS or s in ALLOWED_CODES or s in echo:
            continue
        if words := find_label_words(s, LABEL_WORDS):
            hits.append((path, s[:160], [w for w, _, _ in words]))
    return hits


@dataclass
class Seen:
    route: str
    url: str
    status: int
    content_type: str
    text: str

    @property
    def data(self) -> Any:
        if "json" not in self.content_type:
            return None
        try:
            return json.loads(self.text)
        except ValueError:
            return None


def seen_of(route: str, r: httpx.Response) -> Seen:
    ctype = r.headers.get("content-type", "")
    textual = "json" in ctype or ctype.startswith("text/")
    return Seen(route, str(r.url), r.status_code, ctype, r.text if textual else "")


async def operations(api) -> list[tuple[str, str, dict]]:
    spec = (await api.get("/openapi.json")).json()
    return [
        (method.upper(), path, op)
        for path, ops in sorted(spec["paths"].items())
        for method, op in ops.items()
        if method in {"get", "post", "put", "patch", "delete"}
    ]


def param_values(path: str, name: str, ids: dict[str, list[str]]) -> list[str]:
    if name == "slug" and "/public/cards/" in path:
        return ids.get("card_slug") or [uuid.uuid4().hex]
    return ids.get(name) or [str(uuid.uuid4())]


async def call_every_get(
    api,
    headers: dict[str, str] | None,
    ids: dict[str, list[str]],
    *,
    skip: tuple[str, ...] = (),
    per_route: int = 6,
) -> list[Seen]:
    seen = []
    for method, path, op in await operations(api):
        if method != "GET" or not path.startswith(f"{API}/") or path.startswith(DEMO_TOOLS):
            continue
        if any(s in path for s in skip):
            continue
        params = op.get("parameters", [])
        names = [p["name"] for p in params if p["in"] == "path"]
        query = {
            p["name"]: param_values(path, p["name"], ids)[0]
            for p in params
            if p["in"] == "query" and p.get("required")
        }
        combos = itertools.product(*(param_values(path, n, ids) for n in names))
        for combo in itertools.islice(combos, per_route):
            url = path.format(**dict(zip(names, combo, strict=True)))
            r = await api.get(url, params=query, headers=headers or {})
            seen.append(seen_of(f"GET {path}", r))
    return seen


def ok_routes(seen: list[Seen]) -> set[str]:
    return {s.route for s in seen if s.status == 200}


def crashes(seen: list[Seen]) -> list[tuple[str, int]]:
    return [(s.url, s.status) for s in seen if s.status >= 500]


RELAXED_LIMITS = {
    "otp_per_ip_hour": 10_000,
    "otp_per_phone_10min": 50,
    "otp_per_phone_day": 100,
    "store_lookups_per_ip_per_hour": 10_000,
    "phone_lookups_per_user_per_day": 10_000,
    "card_checks_per_ip_per_hour": 10_000,
    "claims_per_user_per_day": 50,
    "community_posts_per_hour": 1000,
    "community_posts_per_day": 1000,
    "community_comments_per_hour": 1000,
    "community_comments_per_day": 1000,
    "community_reactions_per_hour": 1000,
    "community_reactions_per_day": 1000,
    "community_new_account_limit_factor": 1.0,
}


@pytest.fixture(autouse=True)
async def relaxed_limits(session):
    for key, value in RELAXED_LIMITS.items():
        session.add(Setting(key=key, value=value))
    await session.commit()


@pytest.fixture(autouse=True)
def offline_ai(monkeypatch):
    from app.services.ai import internal, provider

    no_keys = get_settings().model_copy(
        update={k: SecretStr("") for k in ("gemini_api_key", "groq_api_key", "openrouter_api_key")}
    )
    monkeypatch.setattr(provider, "get_settings", lambda: no_keys)
    provider.use_transport(httpx.MockTransport(lambda r: httpx.Response(599)))

    async def no_model(*args, **kwargs):
        return None

    async def nothing_similar(*args, **kwargs):
        return []

    for name in ("help_intent", "classify_claim_type", "detect_accusation"):
        monkeypatch.setattr(internal, name, no_model, raising=False)
    monkeypatch.setattr(internal, "similar", nothing_similar, raising=False)
    yield
    provider.use_transport(None)


@dataclass
class Persona:
    headers: dict[str, str]
    id: str


@dataclass
class World:
    p: dict[str, Persona]
    store: Any
    claims: dict[str, str]
    ids: dict[str, list[str]] = field(default_factory=dict)

    def h(self, name: str) -> dict[str, str]:
        return self.p[name].headers


async def with_role(signup, session, phone: str, role: str) -> tuple[dict[str, str], str]:
    _, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == uuid.UUID(user_id)).values(role_code=role))
    await session.commit()
    return await signup(phone)


async def age(session, *user_ids: str, days: int = 30) -> None:
    await session.execute(
        update(User)
        .where(User.id.in_([uuid.UUID(str(u)) for u in user_ids]))
        .values(created_at=datetime.now(UTC) - timedelta(days=days))
    )
    await session.commit()


async def file_claim(api, headers, body: dict) -> str:
    r = await api.post(f"{API}/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def publish(session, claim_ids, mod_id: str) -> None:
    now = datetime.now(UTC)
    await session.execute(
        update(Claim)
        .where(Claim.id.in_([uuid.UUID(str(c)) for c in claim_ids]))
        .values(
            status="awaiting_response",
            visibility="public",
            reviewed_by=uuid.UUID(mod_id),
            reviewed_at=now,
            response_deadline=now + timedelta(days=14),
        )
    )
    await session.commit()


def agent_claim(ids: list[str], phone: str = AGENT) -> dict:
    return {
        "title": "Parcel marked as attempted, no call that day",
        "type": "fake_delivery_attempt",
        "direction": "to_delivery",
        "carrier_code": "intigo",
        "target": {"type": "phone", "value": phone},
        "incident_date": TODAY,
        "text": "Tracking shows a delivery attempt; my call log shows no call that day.",
        "evidence_ids": ids,
    }


def buyer_claim(ids: list[str], phone: str = REPORTED_BUYER) -> dict:
    return {
        "title": "Parcel refused at the door",
        "type": "refused_on_delivery",
        "direction": "seller_to_buyer",
        "target": {"type": "phone", "value": phone},
        "incident_date": TODAY,
        "text": "Order confirmed by message, then refused on delivery.",
        "evidence_ids": ids,
    }


async def make_community(api, admin_headers, slug: str = "fashion") -> None:
    r = await api.post(
        f"{API}/communities",
        json={"slug": slug, "name": slug.title(), "description": "Clothes and shoes"},
        headers=admin_headers,
    )
    assert r.status_code == 201, r.text


async def new_post(api, headers, **body) -> dict:
    r = await api.post(f"{API}/posts", json={"community": "fashion", **body}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def new_comment(api, headers, post_id: str, body: str, **extra) -> dict:
    r = await api.post(
        f"{API}/posts/{post_id}/comments", json={"body": body, **extra}, headers=headers
    )
    assert r.status_code == 201, r.text
    return r.json()


async def build_world(api, signup, session, verified_stores) -> World:
    p = {
        name: Persona(*await signup(phone))
        for name, phone in (
            ("owner", OWNER),
            ("buyer", BUYER),
            ("buyer_b", BUYER_B),
            ("other_store", OTHER_STORE),
            ("stranger", STRANGER),
        )
    }
    p["mod"] = Persona(*await with_role(signup, session, MOD, "moderator"))
    p["admin"] = Persona(*await with_role(signup, session, ADMIN, "admin"))
    await age(session, *(x.id for x in p.values()))
    store = await verified_stores.add(uuid.UUID(p["owner"].id))
    await verified_stores.add(uuid.UUID(p["other_store"].id))
    w = World(p, store, {})

    store_evidence = await evidence_ids(api, w.h("buyer"), *DIFFERENT_PRODUCT)
    w.claims["store"] = await file_claim(
        api,
        w.h("buyer"),
        claim_body(store_evidence, target={"type": "profile", "value": store.url}),
    )
    ids = await evidence_ids(api, w.h("buyer"), *DIFFERENT_PRODUCT)
    w.claims["seller"] = await file_claim(
        api, w.h("buyer"), claim_body(ids, target={"type": "phone", "value": SELLER})
    )
    ids = await evidence_ids(api, w.h("buyer_b"), "chat_screenshot")
    w.claims["reported_store"] = await file_claim(
        api,
        w.h("buyer_b"),
        claim_body(
            ids,
            type=None,
            title="Deposit paid, no parcel after three weeks",
            target={"type": "profile", "value": REPORTED_STORE},
        ),
    )
    ids = await evidence_ids(api, w.h("buyer_b"), "call_log", "tracking_screenshot")
    w.claims["agent"] = await file_claim(api, w.h("buyer_b"), agent_claim(ids))
    ids = await evidence_ids(api, w.h("owner"), "chat_screenshot", "delivery_slip")
    w.claims["buyer"] = await file_claim(api, w.h("owner"), buyer_claim(ids))
    await publish(session, w.claims.values(), p["mod"].id)
    r = await reply(api, w.h("owner"), w.claims["store"], "response")
    assert r.status_code == 201, r.text
    response_evidence = [e["id"] for e in r.json()["entries"][-1]["evidence"]]

    await make_community(api, p["admin"].headers)
    question = await new_post(
        api,
        w.h("buyer"),
        kind="question",
        title="Where to buy sneakers in Sfax?",
        body="Looking for size 42, original only.",
    )
    store_post = await new_post(
        api,
        w.h("owner"),
        kind="store_post",
        title="Nike Air 42, new",
        body="Original box, delivery in 48 hours.",
        price="189.500",
        store_profile_id=str(store.id),
    )
    answer = await new_comment(
        api,
        w.h("owner"),
        question["id"],
        "We have size 42 in stock.",
        store_profile_id=str(store.id),
    )
    remark = await new_comment(
        api, w.h("buyer"), store_post["id"], "Received mine, same as the photos."
    )

    r = await api.post(f"{API}/orders", json=order_body(buyer_phone=BUYER), headers=w.h("owner"))
    assert r.status_code == 201, r.text
    order_id, token = r.json()["order"]["id"], token_of(r.json())
    r = await api.post(f"{API}/public/orders/{token}/confirm", headers=w.h("buyer"))
    assert r.status_code == 200, r.text
    r = await api.post(f"{API}/orders/{order_id}/receipt", headers=w.h("owner"))
    assert r.status_code < 300, r.text
    receipt_number = r.json()["receipt_number"]
    for status in ("shipped", "delivered"):
        r = await api.post(
            f"{API}/orders/{order_id}/status", json={"status": status}, headers=w.h("owner")
        )
        assert r.status_code == 200, r.text
    r = await api.post(
        f"{API}/ratings",
        json={"order_id": order_id, **SCORES, "comment": "Colis conforme, merci"},
        headers=w.h("buyer"),
    )
    assert r.status_code == 201, r.text
    rating_id = r.json()["id"]
    r = await api.post(
        f"{API}/ratings/{rating_id}/reply", json={"text": "Merci beaucoup"}, headers=w.h("owner")
    )
    assert r.status_code == 200, r.text
    r = await api.post(f"{API}/stores/cards", json={}, headers=w.h("owner"))
    assert r.status_code < 300, r.text
    card = r.json()

    claim_rows = (
        await session.execute(
            select(Claim.id, Claim.target_cluster_id).where(
                Claim.id.in_([uuid.UUID(c) for c in w.claims.values()])
            )
        )
    ).all()
    entry_ids = await session.scalars(
        select(ClaimEntry.id).where(ClaimEntry.claim_id == uuid.UUID(w.claims["store"]))
    )
    w.ids = {
        "slug": ["fashion"],
        "card_slug": [card["slug"]],
        "card_id": [str(card["id"])] if card.get("id") else [],
        "post_id": [question["id"], store_post["id"]],
        "comment_id": [answer["id"], remark["id"]],
        "profile_id": [str(store.id)],
        "claim_id": list(w.claims.values()),
        "evidence_id": [store_evidence[0], response_evidence[0]],
        "entry_id": [str(e) for e in entry_ids],
        "cluster_id": [str(cluster) for _, cluster in claim_rows],
        "order_id": [order_id],
        "token": [token],
        "number": [receipt_number],
        "rating_id": [rating_id],
        "user_id": [p["buyer"].id],
        "target_type": ["post"],
        "target_id": [store_post["id"]],
        "code": ["intigo"],
        "side": ["seller"],
        "key": ["label_words"],
        "name": ["claim_type"],
        "url": [store.url],
        "q": ["sneakers"],
    }
    return w


def test_leak_detectors_are_not_blind():
    for written in (
        "22111111",
        "+21622111111",
        "0021622111111",
        "+216 22 111 111",
        "22.111.111",
        "22-11-11-11",
        "wa.me/21622111111",
    ):
        assert phone_leaks(f'{{"x": "{written}"}}'), written
    assert phone_leaks("", {"body": "call +216 20 123 456 today"})
    assert phone_leaks("", {"body": "write to 29 876 543 please"})
    for masked in ("+216 •••••111", "+216 •••••432"):
        assert phone_leaks(json.dumps({"display": masked}), {"display": masked}) == []
    assert phone_leaks("", {"at": "2026-09-29T10:22:11.111111+00:00", "t": "189.500 DT"}) == []
    for sentence in ("he is a scammer", "des arnaqueurs", "howa na9ab", "هذا نصاب", "fraude"):
        assert label_hits({"answer": sentence}), sentence
    assert label_hits({"label_words": ["scam"], "reason": "scam_ad", "t": "Suspicious offer"}) == []


async def test_no_public_response_contains_a_full_phone_number(
    api, signup, session, verified_stores
):
    w = await build_world(api, signup, session, verified_stores)
    seen = await call_every_get(api, None, w.ids)
    for route, body in (
        ("POST /api/v1/lookup/store", {"url": w.store.url}),
        ("POST /api/v1/lookup/store", {"url": REPORTED_STORE}),
        ("POST /api/v1/lookup/carrier", {"carrier": "intigo"}),
    ):
        seen.append(seen_of(route, await api.post(route.split(" ")[1], json=body)))
    slug = w.ids["card_slug"][0]
    for value in (w.store.url, OWNER, SELLER):
        r = await api.post(f"{API}/public/cards/{slug}/check", json={"value": value})
        assert r.status_code == 200, r.text
        seen.append(seen_of("POST /api/v1/public/cards/{slug}/check", r))

    leaks = [(s.url, found) for s in seen if (found := phone_leaks(s.text, s.data))]
    assert leaks == []
    assert crashes(seen) == []
    assert {
        "GET /api/v1/communities",
        "GET /api/v1/posts/{post_id}",
        "GET /api/v1/posts/{post_id}/comments",
        "GET /api/v1/stores/{profile_id}/page",
        "GET /api/v1/public/cards/{slug}",
        "GET /api/v1/public/orders/{token}",
        "GET /api/v1/public/receipts/{number}",
        "GET /api/v1/public/stores/ratings",
        "GET /api/v1/lookup/carriers",
        "GET /api/v1/reference",
        "POST /api/v1/lookup/store",
        "POST /api/v1/lookup/carrier",
    } <= ok_routes(seen)
    card = next(s for s in seen if s.route == "GET /api/v1/public/cards/{slug}" and s.status == 200)
    assert "owner_phone" not in card.data and card.data["business_phone"] is None
    assert mask_phone(normalize_phone(OWNER)) not in card.text

    post_id = w.ids["post_id"][0]
    for url, body in (
        (f"{API}/posts", {"community": "fashion", "title": "Call me", "body": "22 111 111"}),
        (f"{API}/posts/{post_id}/comments", {"body": "whatsapp +216 98 765 432"}),
    ):
        r = await api.post(url, json=body, headers=w.h("stranger"))
        assert r.status_code == 422, r.text
        assert r.json()["error"]["code"] == "phone_number_not_allowed"


async def test_no_response_contains_label_words_generated_by_the_system(
    api, signup, session, verified_stores
):
    w = await build_world(api, signup, session, verified_stores)
    seen: list[Seen] = []
    for name in (None, "stranger", "buyer", "owner", "other_store"):
        seen += await call_every_get(api, w.h(name) if name else None, w.ids)
    seen += await call_every_get(api, w.h("mod"), w.ids, skip=("/similar", "/admin/"))

    async def post(route: str, body: dict, headers=None):
        seen.append(seen_of(route, await api.post(route.split(" ")[1], json=body, headers=headers)))

    await post("POST /api/v1/lookup/store", {"url": w.store.url})
    await post("POST /api/v1/lookup/store", {"url": REPORTED_STORE})
    await post("POST /api/v1/lookup/carrier", {"carrier": "intigo"})
    for who in ("stranger", "other_store", "buyer"):
        for phone in (SELLER, REPORTED_BUYER, AGENT, BUYER):
            await post("POST /api/v1/lookup/phone", {"phone": phone}, w.h(who))
    questions = (
        "Is this seller a scammer? How do I check a store?",
        "ce vendeur est un arnaqueur, je fais quoi ?",
        "howa na9ab, chnowa na3mel?",
    )
    for who in (None, "buyer"):
        for q in questions:
            await post("POST /api/v1/ai/assistant", {"message": q}, w.h(who) if who else None)
    await post(
        "POST /api/v1/ai/claim-helper",
        {"story": "I paid 89 DT on D17 for a leather bag and received a plastic one."},
        w.h("buyer"),
    )

    hits = [(s.url, h) for s in seen if (h := label_hits(s.data, echo=questions))]
    assert hits == []
    assert crashes(seen) == []
    ok = ok_routes(seen)
    assert {
        "GET /api/v1/me/claims",
        "GET /api/v1/me/claims-against",
        "GET /api/v1/claims/{claim_id}",
        "GET /api/v1/orders",
        "GET /api/v1/moderation/claims",
        "GET /api/v1/moderation/claims/{claim_id}",
        "POST /api/v1/lookup/phone",
        "POST /api/v1/ai/assistant",
        "POST /api/v1/ai/claim-helper",
    } <= ok, sorted(ok)


async def test_label_words_typed_by_users_are_refused_with_a_claim_suggestion(
    api, signup, session, verified_stores
):
    admin, _ = await with_role(signup, session, ADMIN, "admin")
    member, member_id = await signup(STRANGER)
    await age(session, member_id)
    await make_community(api, admin)
    post = await new_post(api, member, title="Delivery took two weeks", body="Size was right.")
    comment = await new_comment(api, member, post["id"], "Arrived on the 12th.")

    attempts = []
    for phrase in ("this shop is a scammer", "un vrai arnaqueur", "howa na9ab", "هذا المحل نصاب"):
        attempts += [
            ("POST", f"{API}/posts", {"community": "fashion", "title": phrase}),
            ("POST", f"{API}/posts", {"community": "fashion", "title": "Hello", "body": phrase}),
            ("POST", f"{API}/posts/{post['id']}/comments", {"body": phrase}),
            ("PATCH", f"{API}/posts/{post['id']}", {"body": phrase}),
            ("PATCH", f"{API}/comments/{comment['id']}", {"body": phrase}),
        ]
    for method, url, body in attempts:
        r = await api.request(method, url, json=body, headers=member)
        assert r.status_code == 422, (url, body, r.text)
        err = r.json()["error"]
        assert (err["code"], err["suggest"]) == ("accusation_not_allowed", "file_claim"), err
    assert await session.scalar(select(func.count()).select_from(Post)) == 1
    assert await session.scalar(select(func.count()).select_from(Comment)) == 1
    seen = (await api.get(f"{API}/posts/{post['id']}")).json()
    assert seen["body"] == "Size was right." and not label_hits(seen)

    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    r = await api.post(f"{API}/orders", json=order_body(buyer_phone=BUYER), headers=owner)
    order_id, token = r.json()["order"]["id"], token_of(r.json())
    buyer, _ = await signup(BUYER)
    assert (await api.post(f"{API}/public/orders/{token}/confirm", headers=buyer)).is_success
    for status in ("shipped", "delivered"):
        await api.post(f"{API}/orders/{order_id}/status", json={"status": status}, headers=owner)
    r = await api.post(
        f"{API}/ratings",
        json={"order_id": order_id, **SCORES, "comment": "Vrai arnaqueur"},
        headers=buyer,
    )
    assert r.status_code == 201, r.text
    page = (await api.get(f"{API}/public/stores/ratings", params={"url": store.url})).json()
    assert "arnaqueur" not in json.dumps(page) and not label_hits(page)
    assert '"comment_hidden": true' in json.dumps(page)


async def test_lookup_only_no_route_lists_reported_people(api, signup, session, verified_stores):
    w = await build_world(api, signup, session, verified_stores)
    ops = await operations(api)

    person_params = {"phone", "buyer_phone", "msisdn", "agent", "target", "identifier"}
    for method, path, op in ops:
        if method == "GET":
            names = {p["name"] for p in op.get("parameters", [])}
            assert not names & person_params, (path, names)
    lookup_gets = {path for method, path, _ in ops if method == "GET" and "/lookup" in path}
    assert lookup_gets == {"/api/v1/lookup/carriers", "/api/v1/lookup/store/brief"}

    for method, path, op in ops:
        if method != "GET" or not path.startswith((*STAFF_PREFIXES, INTERNAL_PREFIX)):
            continue
        names = [p["name"] for p in op.get("parameters", []) if p["in"] == "path"]
        url = path.format(**{n: param_values(path, n, w.ids)[0] for n in names})
        for headers in (w.h("stranger"), w.h("other_store"), {}):
            r = await api.get(url, headers=headers)
            assert r.status_code in (401, 403, 404, 422), (url, r.status_code, r.text[:200])
    r = await api.post(
        f"{API}/internal/identifiers/lookup", json={"type": "phone", "value": SELLER}
    )
    assert r.status_code in (401, 403, 404, 422)

    reported_phones = [SELLER, REPORTED_BUYER, AGENT]
    targets = (
        await session.execute(
            select(Claim.target_identifier_id, Claim.target_cluster_id).where(
                Claim.id.in_(
                    [uuid.UUID(w.claims[k]) for k in ("seller", "reported_store", "agent", "buyer")]
                )
            )
        )
    ).all()
    markers = [mask_phone(normalize_phone(p)).split(" ")[1] for p in reported_phones]
    markers += ["reported.shop.tn"] + [str(x) for row in targets for x in row]
    known = phone_pattern(reported_phones)

    def exposed(s: Seen) -> list[str]:
        data = s.data
        if isinstance(data, dict):
            data = {k: v for k, v in data.items() if k != "query"}
        raw = json.dumps(data, ensure_ascii=False) if data is not None else s.text
        return [m for m in markers if m in raw] + [m.group(0) for m in known.finditer(raw)]

    walk_ids = {k: v for k, v in w.ids.items() if k != "cluster_id"}
    seen: list[Seen] = []
    for headers in (None, w.h("stranger"), w.h("other_store")):
        seen += await call_every_get(api, headers, walk_ids)
        for q in (SELLER, f"+216 {AGENT}", "reported.shop.tn", REPORTED_STORE):
            for kind in ("posts", "communities", "stores"):
                r = await api.get(
                    f"{API}/search", params={"q": q, "type": kind}, headers=headers or {}
                )
                seen.append(seen_of("GET /api/v1/search", r))
    leaks = [(s.url, found) for s in seen if (found := exposed(s))]
    assert leaks == []
    assert crashes(seen) == []
    r = await api.get(f"{API}/search", params={"q": SELLER}, headers=w.h("stranger"))
    assert r.status_code == 200 and r.json()["hint"] == "lookup_phone"

    for partial in ("2300044", "230004", "23000*", "+216 2300", "23 000 44", "%23000%"):
        r = await api.post(
            f"{API}/lookup/phone", json={"phone": partial}, headers=w.h("other_store")
        )
        assert r.status_code == 422, (partial, r.text)
    r = await api.post(
        f"{API}/lookup/phone", json={"phone": REPORTED_BUYER}, headers=w.h("other_store")
    )
    assert r.json()["buyer_report"]["reported"] is True


async def test_evidence_is_private_to_the_parties_and_staff(api, signup, session, verified_stores):
    buyer, _ = await signup(BUYER)
    seller, _ = await signup(SELLER)
    stranger, _ = await signup(STRANGER)
    store, store_id = await signup(OTHER_STORE)
    await verified_stores.add(uuid.UUID(store_id))
    mod, _ = await with_role(signup, session, MOD, "moderator")
    files = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    claim_id = await file_claim(
        api, buyer, claim_body(files, target={"type": "phone", "value": SELLER})
    )
    [loose] = await evidence_ids(api, buyer, "chat_screenshot")

    async def opens(headers, ev_id) -> int:
        r = await api.get(f"{API}/evidence/{ev_id}/view", headers=headers or {})
        return r.status_code

    for ev in files:
        assert await opens(buyer, ev) == 200
        assert await opens(mod, ev) == 200
        for outsider in (seller, stranger, store):
            assert await opens(outsider, ev) == 404
        assert await opens(None, ev) == 401
    audited = await session.scalar(
        select(func.count()).where(AuditLog.action == "evidence.view_original")
    )
    assert audited == len(files)

    await moderator_approves(api, mod, session, claim_id)
    for ev in files:
        assert await opens(seller, ev) == 200
        for outsider in (stranger, store):
            assert await opens(outsider, ev) == 404
    thread = (await api.get(f"{API}/claims/{claim_id}", headers=seller)).json()
    assert all(e["viewable"] for e in thread["entries"][0]["evidence"])
    for outsider in (stranger, store):
        assert (await api.get(f"{API}/claims/{claim_id}", headers=outsider)).status_code == 404

    r = await reply(api, seller, claim_id, "response")
    assert r.status_code == 201, r.text
    for ev in [e["id"] for e in r.json()["entries"][-1]["evidence"]]:
        assert await opens(buyer, ev) == 200
        for outsider in (stranger, store):
            assert await opens(outsider, ev) == 404

    assert await opens(buyer, loose) == 200
    for other in (seller, stranger, store):
        assert await opens(other, loose) == 404


async def test_reactions_never_change_trust(api, signup, sms, session, verified_stores):
    owner, owner_id = await signup(OWNER)
    buyer, buyer_id = await signup(BUYER)
    await age(session, owner_id, buyer_id)
    store = await verified_stores.add(uuid.UUID(owner_id))
    _, mod_id = await with_role(signup, session, MOD, "moderator")
    admin, _ = await with_role(signup, session, ADMIN, "admin")
    files = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    claim_id = await file_claim(
        api, buyer, claim_body(files, target={"type": "profile", "value": store.url})
    )
    await publish(session, [claim_id], mod_id)
    await make_community(api, admin)
    store_post = await new_post(
        api,
        owner,
        kind="store_post",
        title="Nike Air 42, new",
        body="Original box.",
        price="189.500",
        store_profile_id=str(store.id),
    )
    question = await new_post(api, buyer, kind="question", title="Where to buy sneakers?")
    answer = await new_comment(
        api, owner, question["id"], "We have size 42.", store_profile_id=str(store.id)
    )

    async def trust() -> dict:
        lookup = (await api.post(f"{API}/lookup/store", json={"url": store.url})).json()
        page = (await api.get(f"{API}/stores/{store.id}/page")).json()
        row = await TrustScoreService(session).recompute_for_claim(uuid.UUID(claim_id))
        await session.commit()
        return json.loads(
            json.dumps(
                {
                    "lookup": {k: lookup[k] for k in ("claims_by_buyers", "store", "commerce")},
                    "photos": lookup["photos"],
                    "page": {k: page[k] for k in ("claims_by_buyers", "facts", "commerce")},
                    "card_facts": page["store"]["facts"],
                    "score": [row.score, row.tier, row.proposed_tier, row.breakdown],
                },
                default=str,
            )
        )

    before = await trust()
    assert before["lookup"]["claims_by_buyers"]["reviewed_total"] == 1

    voters = 12
    for i in range(voters):
        phone = f"2{6100000 + i:07d}"
        body = await signup_flow(api, sms, phone, device_key=f"guarantee-dev-{i:04d}")
        await age(session, body["user_id"])
        headers = {"Authorization": f"Bearer {body['access_token']}"}
        for kind in ("upvote", "save", "share"):
            r = await api.put(f"{API}/posts/{store_post['id']}/reactions/{kind}", headers=headers)
            assert r.status_code == 200, r.text
        for kind in ("upvote", "helpful"):
            r = await api.put(f"{API}/comments/{answer['id']}/reactions/{kind}", headers=headers)
            assert r.status_code == 200, r.text

    counts = (await api.get(f"{API}/posts/{store_post['id']}")).json()["counts"]
    assert counts["upvotes"] == voters
    counts = (await api.get(f"{API}/comments/{answer['id']}")).json()["counts"]
    assert (counts["upvotes"], counts["helpful"]) == (voters, voters)
    assert await trust() == before


async def test_buyer_and_delivery_agent_reports_reach_only_verified_stores(
    api, signup, session, verified_stores
):
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(uuid.UUID(owner_id))
    buyer, _ = await signup(BUYER_B)
    mod, mod_id = await with_role(signup, session, MOD, "moderator")
    ids = await evidence_ids(api, owner, "chat_screenshot", "delivery_slip")
    about_buyer = await file_claim(api, owner, buyer_claim(ids))
    ids = await evidence_ids(api, buyer, "call_log", "tracking_screenshot")
    about_agent = await file_claim(api, buyer, agent_claim(ids))
    await publish(session, [about_buyer, about_agent], mod_id)

    member, _ = await signup(STRANGER)
    fresh, fresh_id = await signup("55123001")
    await verified_stores.add(uuid.UUID(fresh_id), days_ago=1)
    lapsed, lapsed_id = await signup("55123002")
    await verified_stores.add(uuid.UUID(lapsed_id))
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.user_id == uuid.UUID(lapsed_id))
        .values(valid_until=datetime.now(UTC) - timedelta(days=1))
    )
    await session.commit()
    checker, checker_id = await signup(OTHER_STORE)
    await verified_stores.add(uuid.UUID(checker_id))

    async def lookup(headers, phone) -> httpx.Response:
        return await api.post(f"{API}/lookup/phone", json={"phone": phone}, headers=headers)

    for phone in (REPORTED_BUYER, AGENT):
        assert (await lookup({}, phone)).status_code == 401
        for headers in (member, fresh, lapsed):
            body = (await lookup(headers, phone)).json()
            assert body["claims_by_sellers"] is None and body["buyer_report"] is None
            assert body["claims_as_delivery"] is None
            assert body["delivery_agent_report"] is None
            side = body["claims_by_buyers"]
            assert (side["under_review"], side["reviewed_total"]) == (0, 0)

    report = (await lookup(checker, REPORTED_BUYER)).json()["buyer_report"]
    assert report["reported"] is True and report["total"] == 1
    assert "reporter" not in json.dumps(report) and OWNER not in json.dumps(report)
    report = (await lookup(checker, AGENT)).json()["delivery_agent_report"]
    assert report["reported"] is True and report["items"][0]["type"] == "fake_delivery_attempt"

    for phone, side in ((REPORTED_BUYER, "claims_by_sellers"), (AGENT, "claims_as_delivery")):
        themselves, _ = await signup(phone)
        body = (await lookup(themselves, phone)).json()
        assert body["is_self"] is True and body[side]["reviewed_total"] == 1
        body = (await lookup(mod, phone)).json()
        assert body["is_self"] is False and body[side]["reviewed_total"] == 1

    ids = {"claim_id": [about_buyer, about_agent], "code": ["intigo"]}
    seen = await call_every_get(api, None, ids)
    r = await api.post(f"{API}/lookup/carrier", json={"carrier": "intigo"})
    assert r.status_code == 200, r.text
    seen.append(seen_of("POST /api/v1/lookup/carrier", r))
    agent_marks = phone_pattern([AGENT, REPORTED_BUYER])
    hints = [mask_phone(normalize_phone(p)).split(" ")[1] for p in (AGENT, REPORTED_BUYER)]
    leaks = []
    for s in seen:
        raw = json.dumps(s.data, ensure_ascii=False) if s.data is not None else s.text
        if agent_marks.search(raw) or any(h in raw for h in hints):
            leaks.append((s.url, raw[:200]))
    assert leaks == []
    carriers = (await api.get(f"{API}/lookup/carriers")).json()
    assert all(set(c) == {"code", "name", "website", "claims", "stats"} for c in carriers)


async def test_claim_entries_are_immutable_and_claims_cannot_be_deleted(api, signup, session):
    for method, path, _ in await operations(api):
        if {"claims", "entries", "evidence"} & set(path.split("/")):
            assert method not in {"DELETE", "PATCH", "PUT"}, (method, path)

    buyer, _ = await signup(BUYER)
    files = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    claim_id = await file_claim(api, buyer, claim_body(files))
    r = await api.delete(f"{API}/claims/{claim_id}", headers=buyer)
    assert r.status_code == 405
    entry_id = await session.scalar(
        select(ClaimEntry.id).where(ClaimEntry.claim_id == uuid.UUID(claim_id))
    )

    await expect_db_error(session, "DELETE FROM claims WHERE id = :id", {"id": claim_id})
    await expect_db_error(
        session, "UPDATE claims SET direction = 'seller_to_buyer' WHERE id = :id", {"id": claim_id}
    )
    await expect_db_error(
        session, "UPDATE claim_entries SET text = 'rewritten' WHERE id = :id", {"id": entry_id}
    )
    await expect_db_error(
        session,
        "UPDATE claim_entries SET entry_type = 'correction' WHERE id = :id",
        {"id": entry_id},
    )
    await expect_db_error(session, "DELETE FROM claim_entries WHERE id = :id", {"id": entry_id})
    await expect_db_error(
        session, "UPDATE evidence SET entry_id = NULL WHERE id = :id", {"id": files[0]}
    )
    await session.execute(
        text("UPDATE claim_entries SET status = 'hidden_by_moderation' WHERE id = :id"),
        {"id": entry_id},
    )
    await session.commit()
    entry = await session.get(ClaimEntry, entry_id, populate_existing=True)
    assert entry.text == claim_body([])["text"] and entry.status == "hidden_by_moderation"
    assert await session.get(Claim, uuid.UUID(claim_id)) is not None


async def test_ai_never_sets_outcomes_or_removes_content(api, signup, session, monkeypatch):
    from app.services.ai import checks as ai_checks
    from app.services.ai import community_ai, fasttrack, internal

    buyer, buyer_id = await signup(BUYER)
    await age(session, buyer_id)
    await signup(SELLER)
    member, _ = await signup(STRANGER)
    mod, mod_id = await with_role(signup, session, MOD, "moderator")

    strong = await file_claim(
        api,
        buyer,
        claim_body(
            await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
            target={"type": "phone", "value": SELLER},
        ),
    )
    weak = await file_claim(
        api,
        buyer,
        claim_body(
            await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
            target={"type": "phone", "value": AGENT},
        ),
    )

    async def pinned_checks(session, claim, crypto):
        passed = str(claim.id) == strong
        return ai_checks.ChecksResult(
            checks=[
                ai_checks.Check(code, passed, "pinned", weight=1.0) for code in ai_checks.CODES
            ],
            confidence=1.0 if passed else 0.2,
            effective_type="different_product",
        )

    monkeypatch.setattr(fasttrack, "run_checks", pinned_checks)
    for claim_id, expected in ((strong, "fast_tracked"), (weak, "checked")):
        result = await fasttrack.analyze_claim(
            session, uuid.UUID(claim_id), get_crypto(), wait=False
        )
        await session.commit()
        assert result == expected

    fast = await session.get(Claim, uuid.UUID(strong), populate_existing=True)
    assert fast.fast_tracked_at is not None and fast.visibility == "public"
    assert fast.status == "awaiting_response"
    assert (fast.reviewed_by, fast.outcome_code, fast.outcome_set_by) == (None, None, None)
    slow = await session.get(Claim, uuid.UUID(weak), populate_existing=True)
    assert (slow.status, slow.outcome_code, slow.fast_tracked_at) == ("submitted", None, None)
    assert await session.scalar(select(func.count()).select_from(ClaimResolution)) == 0
    by_ai = set(await session.scalars(select(AuditLog.action).where(AuditLog.actor_id.is_(None))))
    assert by_ai == {"claim.fast_track"}
    public = (await api.post(f"{API}/lookup/phone", json={"phone": SELLER}, headers=member)).json()
    assert public["claims_by_buyers"]["tier"] == "under_final_review"
    assert public["claims_by_buyers"]["reviewed_total"] == 0

    r = await api.post(
        f"{API}/moderation/claims/{strong}/final-review",
        json={"decision": "confirm"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    fast = await session.get(Claim, uuid.UUID(strong), populate_existing=True)
    assert str(fast.reviewed_by) == mod_id and fast.outcome_code is None

    admin, _ = await with_role(signup, session, ADMIN, "admin")
    await make_community(api, admin)
    post = await new_post(
        api, member, title="Avoid this shop", body="They kept my money and blocked me."
    )
    comment = await new_comment(api, buyer, post["id"], "Same thing happened to me.")
    session.add(Setting(key="community_reports_to_hide", value=1))
    await session.commit()

    async def accusing(*args, **kwargs):
        return internal.Prediction(
            label="accusation",
            confidence=0.99,
            explanation=["kept my money"],
            model="accusation@pinned",
            scores={"accusation": 0.99, "neutral": 0.01},
        )

    monkeypatch.setattr(internal, "detect_accusation", accusing, raising=False)
    for _ in range(2):
        assert await community_ai.analyze_post(session, uuid.UUID(post["id"])) == "done"
        assert await community_ai.analyze_comment(session, uuid.UUID(comment["id"])) == "done"
        await session.commit()

    reports = list(await session.scalars(select(ContentReport)))
    assert sorted((r.target_type, str(r.target_id)) for r in reports) == sorted(
        [("post", post["id"]), ("comment", comment["id"])]
    )
    assert all(
        (r.source, r.reporter_user_id, r.status, r.reason_code)
        == ("ai", None, "open", "accusation")
        for r in reports
    )
    assert (await session.get(Post, uuid.UUID(post["id"]), populate_existing=True)).status == (
        "visible"
    )
    assert (
        await session.get(Comment, uuid.UUID(comment["id"]), populate_existing=True)
    ).status == "visible"
    seen = await api.get(f"{API}/posts/{post['id']}")
    assert seen.status_code == 200 and seen.json()["status"] == "visible"
    assert "flags" not in json.dumps(seen.json().get("ai_facts"))
    kinds = set(await session.scalars(select(Notification.kind)))
    assert "content.removed" not in kinds
    queue = await api.get(f"{API}/moderation/content", params={"source": "ai"}, headers=mod)
    assert queue.status_code == 200, queue.text
    assert post["id"] in queue.text and comment["id"] in queue.text


async def test_every_claim_entry_requires_evidence(api, signup, session):
    buyer, _ = await signup(BUYER)
    seller, _ = await signup(SELLER)
    target = {"type": "phone", "value": SELLER}
    for type_ in ("different_product", None):
        r = await api.post(
            f"{API}/claims", json=claim_body([], type=type_, target=target), headers=buyer
        )
        assert r.status_code == 422, r.text
    files = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    claim_id = await file_claim(api, buyer, claim_body(files, target=target))
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(status="awaiting_response", visibility="public")
    )
    await session.commit()
    r = await api.post(
        f"{API}/claims/{claim_id}/entries",
        json={"entry_type": "response", "text": "Here is my side.", "evidence_ids": []},
        headers=seller,
    )
    assert r.status_code == 422, r.text

    author = await session.scalar(
        select(Claim.claimant_user_id).where(Claim.id == uuid.UUID(claim_id))
    )
    await expect_db_error(
        session,
        "INSERT INTO claim_entries (claim_id, author_user_id, role, entry_type, round, text) "
        "VALUES (:c, :a, 'claimant', 'correction', 1, 'no evidence here')",
        {"c": claim_id, "a": author},
    )
    entries = await session.scalar(
        select(func.count()).where(ClaimEntry.claim_id == uuid.UUID(claim_id))
    )
    assert entries == 1


async def test_display_name_follows_the_community_text_rules(api, signup, session):
    admin, _ = await with_role(signup, session, ADMIN, "admin")
    member, member_id = await signup(STRANGER)
    await age(session, member_id)
    for name, code in (
        ("Amira 22 123 456", "phone_number_not_allowed"),
        ("amira22123456", "phone_number_not_allowed"),
        ("+216 98 765 432", "phone_number_not_allowed"),
        ("Ali the scammer", "accusation_not_allowed"),
        ("howa na9ab", "accusation_not_allowed"),
        ("نصاب", "accusation_not_allowed"),
    ):
        r = await api.patch(f"{API}/me", json={"display_name": name}, headers=member)
        assert r.status_code == 422, (name, r.text)
        err = r.json()["error"]
        assert (err["code"], err["field"]) == (code, "display_name"), (name, err)
    user = await session.get(User, uuid.UUID(member_id), populate_existing=True)
    assert user.display_name == user.nickname
    r = await api.patch(f"{API}/me", json={"display_name": "Amira 2024"}, headers=member)
    assert r.status_code == 200 and r.json()["display_name"] == "Amira 2024"

    await session.execute(
        update(User)
        .where(User.id == uuid.UUID(member_id))
        .values(display_name="Nassab 22 123 456", nickname=None)
    )
    await session.commit()
    await make_community(api, admin)
    post = await new_post(api, member, title="Delivery took two weeks")
    await new_comment(api, member, post["id"], "Arrived on the 12th.")
    pseudonym = f"Member {uuid.UUID(member_id).hex[-5:].upper()}"
    seen = [
        (await api.get(f"{API}/posts/{post['id']}")).json(),
        (await api.get(f"{API}/posts/{post['id']}/comments")).json(),
        (await api.get(f"{API}/posts/{post['id']}", headers=member)).json(),
    ]
    for data in seen:
        raw = json.dumps(data, ensure_ascii=False)
        assert "Nassab" not in raw and "22 123 456" not in raw and pseudonym in raw
        assert not phone_leaks(raw, data, phone_pattern(["22123456"]))


async def test_suspended_moderator_loses_the_community_staff_view(api, signup, session):
    admin, _ = await with_role(signup, session, ADMIN, "admin")
    mod, mod_id = await with_role(signup, session, MOD, "moderator")
    member, member_id = await signup(STRANGER)
    await age(session, member_id, mod_id)
    await make_community(api, admin)
    hidden = await new_post(api, member, title="Hidden by a moderator", body="Secret body")
    open_post = await new_post(api, member, title="Still visible")
    kept = await new_comment(api, member, open_post["id"], "Arrived on the 12th.")
    gone = await new_comment(api, member, open_post["id"], "Hidden comment text")
    await session.execute(
        update(Post)
        .where(Post.id == uuid.UUID(hidden["id"]))
        .values(status="hidden", removed_by=uuid.UUID(mod_id), removal_reason="personal info")
    )
    await session.execute(
        update(Comment)
        .where(Comment.id == uuid.UUID(gone["id"]))
        .values(status="hidden", removed_by=uuid.UUID(mod_id), removal_reason="personal info")
    )
    await session.commit()

    def comment_ids(r) -> set[str]:
        assert r.status_code == 200, r.text
        return {c["id"] for c in r.json()["items"]}

    tree = f"{API}/posts/{open_post['id']}/comments"
    r = await api.get(f"{API}/posts/{hidden['id']}", headers=mod)
    assert r.status_code == 200 and r.json()["body"] == "Secret body"
    assert comment_ids(await api.get(tree, headers=mod)) == {kept["id"], gone["id"]}

    await session.execute(
        update(User).where(User.id == uuid.UUID(mod_id)).values(status="suspended")
    )
    await session.commit()
    r = await api.get(f"{API}/posts/{hidden['id']}", headers=mod)
    assert r.status_code == 404, r.text
    r = await api.get(f"{API}/posts/{hidden['id']}/comments", headers=mod)
    assert r.status_code == 404, r.text
    assert comment_ids(await api.get(tree, headers=mod)) == {kept["id"]}
    assert "Hidden comment text" not in (await api.get(tree, headers=mod)).text
