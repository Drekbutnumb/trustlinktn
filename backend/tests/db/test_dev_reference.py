"""GET /reference (public form data), CORS, and the dev-only demo tools."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.demo.personas import PERSONAS
from app.models.claims import Claim, ClaimType
from app.models.system import OutboxJob
from app.services.identity.service import IdentityService
from app.services.sms import push_dev_message


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


# ---------- reference ----------


async def test_reference_lists_form_data_without_sign_in(api, session):
    await session.execute(
        update(ClaimType).where(ClaimType.code == "fake_listing").values(active=False)
    )
    await session.commit()
    try:
        r = await api.get("/api/v1/reference")
    finally:  # the lookup rows outlive the test: the next tests of this worker need the type
        await session.execute(
            update(ClaimType).where(ClaimType.code == "fake_listing").values(active=True)
        )
        await session.commit()
    assert r.status_code == 200, r.text
    body = r.json()
    types = {t["code"]: t for t in body["claim_types"]}
    assert "fake_listing" not in types  # inactive types are hidden
    paid = types["paid_not_received"]
    assert paid["direction"] == "buyer_to_seller"
    assert paid["required_evidence"] and all(paid["required_evidence"])
    assert types["cod_not_remitted"]["reporter_roles"] == ["store"]
    assert types["cod_not_remitted"]["direction"] == "to_delivery"
    assert {"code", "description"} <= set(body["evidence_kinds"][0])
    assert "intigo" in {c["code"] for c in body["carriers"]}
    assert "cod" in {m["code"] for m in body["payment_methods"]}
    assert "unanswered" in {o["code"] for o in body["claim_outcomes"]}
    assert body["platforms"]
    assert "scammer" in body["label_words"]
    assert body["limits"]["evidence_max_image_mb"] == 15


async def test_cors_preflight_from_web_app(api):
    r = await api.options(
        "/api/v1/auth/otp/request",
        headers={
            "Origin": "http://127.0.0.1:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://127.0.0.1:3000"
    assert r.headers["access-control-allow-credentials"] == "true"


# ---------- dev tools ----------


async def test_personas_and_login_as(api, session):
    r = await api.get("/api/v1/dev/personas")
    assert r.status_code == 200
    personas = {p["key"]: p for p in r.json()}
    assert list(personas) == [p.key for p in PERSONAS]
    assert personas["moderator"]["account"] is None  # not seeded in this test
    assert personas["colisexpress_agent"]["can_sign_in"] is False

    r = await api.post("/api/v1/dev/login-as", json={"key": "moderator"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["role"] == "moderator" and body["refresh_token"]
    me = await api.get("/api/v1/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200

    # Same account the second time; the list now shows it.
    again = (await api.post("/api/v1/dev/login-as", json={"key": "moderator"})).json()
    assert again["user_id"] == body["user_id"] and again["is_new"] is False
    personas = {p["key"]: p for p in (await api.get("/api/v1/dev/personas")).json()}
    assert personas["moderator"]["account"]["user_id"] == body["user_id"]


async def test_login_as_web_sets_cookie(api):
    r = await api.post(
        "/api/v1/dev/login-as", json={"key": "buyer_amira"}, headers={"X-Client-Type": "web"}
    )
    assert r.status_code == 200
    assert r.json()["refresh_token"] is None
    assert r.cookies.get("tl_refresh")


async def test_login_as_rejects_numbers_and_unknown_keys(api):
    r = await api.post("/api/v1/dev/login-as", json={"key": "colisexpress_agent"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "no_account"
    r = await api.post("/api/v1/dev/login-as", json={"key": "nobody"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "persona_not_found"


async def test_dev_tools_are_404_when_off(api):
    from app.main import app

    off = get_settings().model_copy(update={"demo_tools": False})
    app.dependency_overrides[get_settings] = lambda: off
    for method, url in [
        ("get", "/api/v1/dev/personas"),
        ("post", "/api/v1/dev/login-as"),
        ("get", "/api/v1/dev/inbox"),
    ]:
        r = await getattr(api, method)(
            url, **({"json": {"key": "moderator"}} if method == "post" else {})
        )
        assert r.status_code == 404, url
    prod = get_settings().model_copy(update={"app_env": "prod"})
    app.dependency_overrides[get_settings] = lambda: prod
    assert (await api.get("/api/v1/dev/personas")).status_code == 404


async def test_inbox_shows_sent_messages_newest_first(api, redis):
    amira = next(p for p in PERSONAS if p.key == "buyer_amira")
    await push_dev_message(redis, "sms", "+21699999999", "TrustLinkTN: 111111")
    await push_dev_message(
        redis, "sms", "+216" + amira.phone.replace(" ", ""), "TrustLinkTN: 222222"
    )
    r = await api.get("/api/v1/dev/inbox")
    assert r.status_code == 200
    msgs = r.json()
    assert [m["text"] for m in msgs] == ["TrustLinkTN: 222222", "TrustLinkTN: 111111"]
    assert msgs[0]["persona"] == "buyer_amira" and msgs[1]["persona"] is None
    only = (await api.get("/api/v1/dev/inbox", params={"persona": "buyer_amira"})).json()
    assert len(only) == 1


async def test_dev_sms_sender_records_to_inbox(monkeypatch, redis):
    """The console sender (dev) copies every SMS to the demo inbox."""
    from app.services import sms as sms_mod

    async def _push(channel, to, text):
        await push_dev_message(redis, channel, to, text)

    monkeypatch.setattr(sms_mod, "record_dev_message", _push)
    await sms_mod.ConsoleSmsSender(record=True).send("+21622123456", "TrustLinkTN: 123456")
    await sms_mod.ConsoleSmsSender().send("+21622123456", "not recorded")
    assert [m["text"] for m in await sms_mod.read_dev_messages(redis)] == ["TrustLinkTN: 123456"]


async def _claim_awaiting_response(api, session) -> Claim:
    body = (await api.post("/api/v1/dev/login-as", json={"key": "buyer_amira"})).json()
    identity = IdentityService(session, get_crypto())
    ident, _ = await identity.add("phone", "98 765 432")
    claim = Claim(
        title="Paid, parcel never came",
        direction="buyer_to_seller",
        claimant_user_id=body["user_id"],
        target_identifier_id=ident.id,
        target_cluster_id=await identity.cluster_id_of(ident.id),
        incident_date=date.today(),
        status="awaiting_response",
        visibility="public",
        response_deadline=datetime.now(UTC) + timedelta(days=14),
    )
    session.add(claim)
    await session.commit()
    return claim


async def test_expire_deadline_closes_as_unanswered(api, session):
    claim = await _claim_awaiting_response(api, session)
    r = await api.post(f"/api/v1/dev/claims/{claim.id}/expire-deadline")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "unanswered" and r.json()["closed_unanswered"] == 1
    await session.refresh(claim)
    assert claim.outcome_code == "unanswered"
    jobs = await session.scalars(select(OutboxJob.job_type))
    assert "claim.closed" in list(jobs)
    # Only claims awaiting a response.
    r = await api.post(f"/api/v1/dev/claims/{claim.id}/expire-deadline")
    assert r.status_code == 409 and r.json()["error"]["code"] == "not_awaiting_response"


async def test_expire_deadline_soon_keeps_claim_open(api, session):
    claim = await _claim_awaiting_response(api, session)
    r = await api.post(f"/api/v1/dev/claims/{claim.id}/expire-deadline", json={"when": "soon"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "awaiting_response"
    assert r.json()["reminders_sent"] == 0  # the other side has no account here
    deadline = datetime.fromisoformat(r.json()["response_deadline"])
    assert timedelta(hours=23) < deadline - datetime.now(UTC) <= timedelta(days=1)
