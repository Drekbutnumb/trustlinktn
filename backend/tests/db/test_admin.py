from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.cli import create_admin
from app.models.claims import ClaimType
from app.models.system import AuditLog, OutboxJob
from app.models.users import User, UserSanction
from app.services import outbox
from app.services.sanctions import end_expired_account_suspensions
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.signup_flow import clear_signup_jobs

ADMIN, MOD, USER, OTHER = "22000001", "22000002", "22111111", "98765432"


async def with_role(signup, session, phone, role):
    """Sign up, set the role, sign in again (role changes revoke old sessions)."""
    _, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code=role))
    await session.commit()
    headers, _ = await signup(phone)
    return headers, user_id


@pytest.fixture
async def admin(signup, session):
    return await with_role(signup, session, ADMIN, "admin")


@pytest.fixture
async def mod(signup, session):
    return await with_role(signup, session, MOD, "moderator")


# ---------- access ----------


async def test_admin_only(api, signup, mod):
    user, _ = await signup(USER)
    for headers in (user, mod[0]):
        assert (await api.get("/api/v1/admin/stats", headers=headers)).status_code == 403


async def test_stats(api, admin, session):
    await clear_signup_jobs(session)
    # claim.submitted has a handler now (AI analysis): waiting like claim.approved.
    # A job type without a handler is parked, not a stuck worker.
    session.add(OutboxJob(job_type="claim.submitted", payload={"claim_id": "x"}))
    session.add(OutboxJob(job_type="claim.approved", payload={"claim_id": "x"}))
    session.add(OutboxJob(job_type="test.no_handler", payload={}))
    await session.commit()
    body = (await api.get("/api/v1/admin/stats", headers=admin[0])).json()
    assert body["users"]["by_role"]["admin"] == 1
    assert set(body["queues"]) >= {"claims_to_review", "stores_to_review", "claims_disputed"}
    assert (body["queues"]["jobs_waiting"], body["queues"]["jobs_parked"]) == (2, 1)
    parked = (await api.get("/api/v1/admin/jobs?state=parked", headers=admin[0])).json()
    assert [j["job_type"] for j in parked] == ["test.no_handler"]
    waiting = (await api.get("/api/v1/admin/jobs?state=waiting", headers=admin[0])).json()
    assert sorted(j["job_type"] for j in waiting) == ["claim.approved", "claim.submitted"]


async def test_stats_timeseries(api, signup, admin):
    user, _ = await signup(USER)
    ids = await evidence_ids(api, user, *DIFFERENT_PRODUCT)
    r = await api.post(
        "/api/v1/claims",
        json=claim_body(ids, target={"type": "phone", "value": OTHER}),
        headers=user,
    )
    assert r.status_code == 201
    r = await api.get("/api/v1/admin/stats/timeseries?days=7", headers=admin[0])
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["series"]) == 7
    today = body["series"][-1]
    assert today["claims_filed"] == 1 and today["claims_approved"] == 0
    assert set(today["claims_closed"]) == {"resolved", "unanswered", "contested", "dismissed"}
    assert body["totals"]["claims_filed"] == 1
    assert body["totals"]["by_type"] == {"different_product": 1}
    assert body["totals"]["by_direction"] == {"buyer_to_seller": 1}
    assert body["totals"]["avg_hours_to_first_moderation"] is None
    r = await api.get("/api/v1/admin/stats/timeseries?days=0", headers=admin[0])
    assert r.status_code == 422


async def test_cli_creates_admin(session, engine):
    def factory():
        return AsyncSession(engine, expire_on_commit=False)

    assert "admin (created)" in await create_admin("22 555 666", session_factory=factory)
    assert "promoted from admin" in await create_admin("+21622555666", session_factory=factory)


# ---------- users ----------


async def test_find_user_and_reveal_phone(api, signup, admin, session):
    await signup(USER)
    r = await api.post("/api/v1/admin/users/find", json={"phone": "22 111 111"}, headers=admin[0])
    user = r.json()
    assert user["phone"] == "+216 •••••111" and "22111111" not in r.text
    r = await api.post(f"/api/v1/admin/users/{user['id']}/reveal-phone", headers=admin[0])
    assert r.json() == {"phone": "+21622111111"}
    logged = await session.scalar(select(AuditLog).where(AuditLog.action == "user.reveal_phone"))
    assert logged.target_id == user["id"]


async def test_roles(api, signup, admin, session):
    user_headers, user_id = await signup(USER)
    r = await api.post(
        f"/api/v1/admin/users/{user_id}/role", json={"role": "moderator"}, headers=admin[0]
    )
    assert r.json()["role"] == "moderator"
    # Old token is revoked so the new role applies immediately.
    assert (await api.get("/api/v1/me", headers=user_headers)).status_code == 401

    r = await api.post(
        f"/api/v1/admin/users/{admin[1]}/role", json={"role": "user"}, headers=admin[0]
    )
    assert r.json()["error"]["code"] == "last_admin"


# ---------- settings & configuration ----------


async def test_settings_live_edit(api, signup, admin):
    body = (await api.get("/api/v1/admin/settings", headers=admin[0])).json()
    row = next(s for s in body if s["key"] == "claims_per_user_per_day")
    assert row == {**row, "value": 5, "default": 5, "overridden": False}

    r = await api.put(
        "/api/v1/admin/settings/claims_per_user_per_day", json={"value": "lots"}, headers=admin[0]
    )
    assert r.json()["error"]["code"] == "invalid_setting"
    r = await api.put(
        "/api/v1/admin/settings/claims_per_user_per_day", json={"value": 1}, headers=admin[0]
    )
    assert next(s for s in r.json() if s["key"] == "claims_per_user_per_day")["value"] == 1

    user, _ = await signup(USER)
    for expected in (201, 429):
        ids = await evidence_ids(api, user, *DIFFERENT_PRODUCT)
        target = {"type": "phone", "value": OTHER if expected == 201 else "55123456"}
        r = await api.post("/api/v1/claims", json=claim_body(ids, target=target), headers=user)
        assert r.status_code == expected

    r = await api.delete("/api/v1/admin/settings/claims_per_user_per_day", headers=admin[0])
    assert next(s for s in r.json() if s["key"] == "claims_per_user_per_day")["overridden"] is False


async def test_settings_limits_and_word_lists(api, admin):
    # 0 would divide by zero in every score recompute.
    for key, value in (("score_saturation", 0), ("score_half_life_days", 0)):
        r = await api.put(f"/api/v1/admin/settings/{key}", json={"value": value}, headers=admin[0])
        assert r.json()["error"]["code"] == "invalid_setting"
    r = await api.put(
        "/api/v1/admin/settings/credibility_start", json={"value": 2}, headers=admin[0]
    )
    assert r.json()["error"]["code"] == "invalid_setting"
    words = {"value": [" Scammer", "7allab"]}
    r = await api.put("/api/v1/admin/settings/label_words", json=words, headers=admin[0])
    assert next(s for s in r.json() if s["key"] == "label_words")["value"] == [
        "scammer",
        "7allab",
    ]
    r = await api.put("/api/v1/admin/settings/label_words", json={"value": 3}, headers=admin[0])
    assert r.json()["error"]["code"] == "invalid_setting"


async def test_settings_objects_and_nested_lists(api, admin):
    async def put(key, value):
        return await api.put(
            f"/api/v1/admin/settings/{key}", json={"value": value}, headers=admin[0]
        )

    def value_of(r, key):
        assert r.status_code == 200, r.text
        return next(s for s in r.json() if s["key"] == key)["value"]

    # A new provider takes the shape of the known ones.
    limits = {"gemini": {"per_minute": 4, "per_day": 100}, "mistral": {"per_minute": 2}}
    assert value_of(await put("ai_provider_limits", limits), "ai_provider_limits") == limits
    weights = {"not_interested": -5, "view": 0.5}  # negative only where the default is
    assert value_of(await put("feed_affinity_weights", weights), "feed_affinity_weights") == (
        weights
    )
    pins = {"assistant": "v1"}  # empty default object: plain values
    assert value_of(await put("ai_prompt_versions", pins), "ai_prompt_versions") == pins
    targets = {"post": ["upvote"], "comment": []}
    got = value_of(await put("community_reaction_targets", targets), "community_reaction_targets")
    assert got == targets
    order = [" Groq", "gemini", "groq"]  # lists of words: trimmed, lowercased, deduplicated
    assert value_of(await put("ai_provider_order", order), "ai_provider_order") == [
        "groq",
        "gemini",
    ]

    for key, value, where in (
        ("ai_provider_limits", {"gemini": {"per_day": "lots"}}, "ai_provider_limits.gemini"),
        ("ai_provider_limits", {"gemini": {"per_day": -1}}, "per_day can't be negative"),
        ("ai_provider_limits", {"gemini": 5}, "ai_provider_limits.gemini expects"),
        ("ai_provider_limits", ["gemini"], "expects"),
        ("ai_provider_limits", {" ": {"per_day": 1}}, "empty key"),
        ("ai_check_weights", {"target_in_evidence": True}, "target_in_evidence expects a number"),
        ("feed_affinity_weights", {"view": -1}, "can't be negative"),
        ("ai_prompt_versions", {"assistant": ["v1"]}, "a text, a number or true/false"),
        ("community_reaction_targets", {"post": "upvote"}, "expects a list"),
        ("community_reaction_targets", {"post": [1]}, "[0] expects a text"),
        ("label_words", ["ok", 3], "label_words[1]"),
        ("label_words", ["ok", " "], "can't be empty"),
        ("feed_top_default_period", " ", "can't be empty"),
        ("ai_external_enabled", 1, "true or false"),
        ("claims_per_user_per_day", True, "a number"),
    ):
        r = await put(key, value)
        assert r.status_code == 422, (key, value, r.text)
        assert r.json()["error"]["code"] == "invalid_setting"
        assert where in r.json()["error"]["message"], r.json()
    # The minimum checks still apply.
    assert (await put("score_saturation", 0.05)).json()["error"]["code"] == "invalid_setting"


def new_row_words(en: str) -> dict:
    """The words a new lookup row needs: its name and description in fr / ar / en."""
    return {
        "name": {"fr": f"FR {en}", "ar": f"عربي {en}", "en": en},
        "descriptions": {"fr": f"FR {en}", "ar": f"عربي {en}", "en": en},
    }


async def test_claim_types_managed_live(api, signup, admin):
    r = await api.put(
        "/api/v1/admin/claim-types/fake_giveaway",
        json={
            **new_row_words("Fake giveaway asking for a fee"),
            "direction": "buyer_to_seller",
            "required_evidence": [["selfie"]],
        },
        headers=admin[0],
    )
    assert r.json()["error"]["code"] == "invalid_required_evidence"
    r = await api.put(
        "/api/v1/admin/claim-types/fake_giveaway",
        json={
            **new_row_words("Fake giveaway asking for a fee"),
            "direction": "buyer_to_seller",
            "required_evidence": [["chat_screenshot", "promo_screenshot"]],
        },
        headers=admin[0],
    )
    assert r.status_code == 200 and r.json()["active"] is True
    assert r.json()["description"] == "Fake giveaway asking for a fee"  # the older field = en

    user, _ = await signup(USER)
    ids = await evidence_ids(api, user, "promo_screenshot")
    body = claim_body(ids, type="fake_giveaway", target={"type": "phone", "value": OTHER})
    assert (await api.post("/api/v1/claims", json=body, headers=user)).status_code == 201

    await api.put(
        "/api/v1/admin/claim-types/wrong_variant", json={"active": False}, headers=admin[0]
    )
    try:
        ids = await evidence_ids(api, user, "chat_screenshot", "item_photo")
        body = claim_body(ids, type="wrong_variant", target={"type": "phone", "value": "55123456"})
        r = await api.post("/api/v1/claims", json=body, headers=user)
        assert r.json()["error"]["code"] == "invalid_type"
    finally:  # lookup tables are not truncated between tests
        await api.put(
            "/api/v1/admin/claim-types/wrong_variant", json={"active": True}, headers=admin[0]
        )
        # the new type stays (a claim used it) but off, so later tests see the seeded list
        await api.put(
            "/api/v1/admin/claim-types/fake_giveaway", json={"active": False}, headers=admin[0]
        )


async def test_delivery_claim_types(api, admin, session):
    r = await api.put(
        "/api/v1/admin/claim-types/cod_partial",
        json={
            **new_row_words("Company paid only part of the collected cash"),
            "direction": "to_delivery",
            "required_evidence": [["chat_screenshot"]],
            "reporter_roles": ["store"],
        },
        headers=admin[0],
    )
    assert r.status_code == 200, r.text
    assert (r.json()["direction"], r.json()["reporter_roles"]) == ("to_delivery", ["store"])
    r = await api.put(
        "/api/v1/admin/claim-types/cod_partial", json={"reporter_roles": None}, headers=admin[0]
    )
    assert r.json()["reporter_roles"] is None and r.json()["direction"] == "to_delivery"
    r = await api.put(
        "/api/v1/admin/claim-types/" + "x" * 40, json={"active": False}, headers=admin[0]
    )
    assert r.status_code == 422
    # Lookup rows outlive a test (only data tables are emptied): leave the list as it was.
    await session.execute(delete(ClaimType).where(ClaimType.code == "cod_partial"))
    await session.commit()


async def test_outcomes_and_evidence_kinds(api, signup, admin):
    r = await api.patch(
        "/api/v1/admin/claim-outcomes/dismissed_insufficient",
        json={"claimant_credibility_penalty": 0.2},
        headers=admin[0],
    )
    assert r.json()["claimant_credibility_penalty"] == 0.2

    r = await api.put(
        "/api/v1/admin/evidence-kinds/voice_note",
        json={"description": "Voice message (WhatsApp)"},
        headers=admin[0],
    )
    # A new kind needs its words in the three languages.
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"
    assert "name.fr" in r.json()["error"]["message"]
    r = await api.put(
        "/api/v1/admin/evidence-kinds/voice_note",
        json={
            "description": "Voice message (WhatsApp)",
            "name": {"fr": "Message vocal", "ar": "رسالة صوتية", "en": "Voice message"},
            "descriptions": {"fr": "Message vocal (WhatsApp)", "ar": "رسالة صوتية (واتساب)"},
        },
        headers=admin[0],
    )
    assert r.json() == {
        "code": "voice_note",
        "description": "Voice message (WhatsApp)",
        "active": True,
        "name": {"fr": "Message vocal", "ar": "رسالة صوتية", "en": "Voice message"},
        "descriptions": {
            "fr": "Message vocal (WhatsApp)",
            "ar": "رسالة صوتية (واتساب)",
            "en": "Voice message (WhatsApp)",
        },
    }
    await api.put(
        "/api/v1/admin/evidence-kinds/voice_note", json={"active": False}, headers=admin[0]
    )
    user, _ = await signup(USER)
    r = await api.post(
        "/api/v1/evidence/uploads",
        json={"kind": "voice_note", "mime": "image/jpeg", "size_bytes": 10},
        headers=user,
    )
    assert r.json()["error"]["code"] == "invalid_kind"


async def test_lookup_words_in_three_languages(api, admin, session):
    """Claim types, outcomes and evidence kinds carry their words in fr / ar / en (migration
    0044): /reference, the public outcomes and the admin lists show them; an admin changes one
    language at a time; the older `description` is the English description."""
    ref = (await api.get("/api/v1/reference")).json()
    for row in ref["claim_types"] + ref["claim_outcomes"] + ref["evidence_kinds"]:
        assert all(row["name"].values()) and all(row["descriptions"].values()), row
        assert row["descriptions"]["en"] == row["description"], row
    wrong = next(t for t in ref["claim_types"] if t["code"] == "wrong_variant")
    assert wrong["name"] == {
        "fr": "Mauvaise taille, couleur ou modèle",
        "ar": "مقاس أو لون أو طراز خاطئ",
        "en": "Wrong size, colour or model",
    }
    # `names`: every code, the inactive ones too (an older claim may carry one).
    assert "dismissed" not in {o["code"] for o in ref["claim_outcomes"]}
    assert ref["names"]["claim_outcomes"]["dismissed"]["fr"] == "Classée par la modération"
    assert set(ref["names"]["evidence_kinds"]) >= {k["code"] for k in ref["evidence_kinds"]}
    public = (await api.get("/api/v1/claim-outcomes")).json()
    assert next(o for o in public if o["code"] == "refunded")["name"]["ar"] == "استرجاع المبلغ"

    try:
        r = await api.patch(
            "/api/v1/admin/claim-outcomes/refunded",
            json={"name": {"fr": "Remboursé"}},
            headers=admin[0],
        )
        assert r.status_code == 200, r.text
        assert r.json()["name"] == {"fr": "Remboursé", "ar": "استرجاع المبلغ", "en": "Refund"}
        r = await api.put(
            "/api/v1/admin/claim-types/wrong_variant",
            json={"description": "Wrong size", "descriptions": {"fr": "Mauvaise taille"}},
            headers=admin[0],
        )
        assert r.json()["description"] == "Wrong size"
        assert r.json()["descriptions"] == {
            "fr": "Mauvaise taille",
            "ar": "مقاس أو لون أو طراز غير الذي تمّ تأكيده",
            "en": "Wrong size",
        }
        # `descriptions.en` wins over the older field when both are sent.
        r = await api.put(
            "/api/v1/admin/claim-types/wrong_variant",
            json={"description": "ignored", "descriptions": {"en": "Wrong size or colour"}},
            headers=admin[0],
        )
        assert r.json()["description"] == "Wrong size or colour"
        r = await api.put(
            "/api/v1/admin/evidence-kinds/item_photo",
            json={"name": {"ar": "   "}},
            headers=admin[0],
        )
        assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"
        rows = await session.scalars(
            select(AuditLog).where(AuditLog.action == "claim_outcome.update")
        )
        assert any((a.detail or {}).get("name") == {"fr": "Remboursé"} for a in rows)
    finally:  # lookup tables are not truncated between tests
        await api.patch(
            "/api/v1/admin/claim-outcomes/refunded",
            json={"name": {"fr": "Remboursement"}},
            headers=admin[0],
        )
        await api.put(
            "/api/v1/admin/claim-types/wrong_variant",
            json={
                "descriptions": {
                    "fr": "Taille, couleur ou modèle autre que celui confirmé",
                    "en": "Wrong size / color / model than confirmed",
                }
            },
            headers=admin[0],
        )


# ---------- audit & jobs ----------


async def test_audit_log_filter(api, admin):
    await api.put(
        "/api/v1/admin/settings/ownership_valid_days", json={"value": 60}, headers=admin[0]
    )
    rows = (await api.get("/api/v1/admin/audit?action=setting.", headers=admin[0])).json()
    assert rows[0]["action"] == "setting.set"
    assert rows[0]["detail"] == {"from": 90, "to": 60}


async def test_jobs(api, admin, session):
    session.add(
        OutboxJob(
            job_type="evidence.uploaded",
            payload={"evidence_id": "x"},
            last_error="ConnectionError('redis down')",
            attempts=3,
        )
    )
    session.add(OutboxJob(job_type="claim.closed", payload={}, dispatched_at=datetime.now(UTC)))
    await session.commit()
    failing = (await api.get("/api/v1/admin/jobs?state=failing", headers=admin[0])).json()
    assert len(failing) == 1
    r = await api.post(f"/api/v1/admin/jobs/{failing[0]['id']}/retry", headers=admin[0])
    assert r.json()["last_error"] is None
    sent = (await api.get("/api/v1/admin/jobs?state=all", headers=admin[0])).json()
    done = next(j for j in sent if j["job_type"] == "claim.closed")
    r = await api.post(f"/api/v1/admin/jobs/{done['id']}/retry", headers=admin[0])
    assert r.json()["error"]["code"] == "already_dispatched"


async def test_worker_failures_are_recorded_and_retried(api, admin, session):
    await clear_signup_jobs(session)
    job = OutboxJob(job_type="claim.approved", payload={"claim_id": "x"})
    session.add(job)
    await session.commit()
    sent: list[str] = []

    async def enqueue(function, _job_id, **kwargs):
        sent.append(_job_id)

    assert await outbox.dispatch(session, enqueue) == 1
    await session.commit()
    assert sent == [f"outbox:{job.id}:1"]

    # The job raises in the worker: back in the table with the error.
    @outbox.track_failures
    async def broken_job(ctx, claim_id):
        raise RuntimeError("provider down")

    def factory():
        return AsyncSession(session.bind, expire_on_commit=False)

    with pytest.raises(RuntimeError):
        await broken_job({"job_id": sent[0], "session_factory": factory}, claim_id="x")
    await session.refresh(job)
    assert job.dispatched_at is None and "provider down" in job.last_error
    failing = (await api.get("/api/v1/admin/jobs?state=failing", headers=admin[0])).json()
    assert [j["id"] for j in failing] == [str(job.id)]

    # Retried automatically with a new job id (a re-used id would be deduplicated).
    assert await outbox.dispatch(session, enqueue) == 1
    await session.commit()
    assert sent[-1] == f"outbox:{job.id}:2"

    # After MAX_ATTEMPTS runs it waits for an admin.
    await session.execute(
        update(OutboxJob)
        .where(OutboxJob.id == job.id)
        .values(dispatched_at=None, last_error="worker: boom", attempts=outbox.MAX_ATTEMPTS)
    )
    await session.commit()
    assert await outbox.dispatch(session, enqueue) == 0
    r = await api.post(f"/api/v1/admin/jobs/{job.id}/retry", headers=admin[0])
    assert r.json()["last_error"] is None
    assert await outbox.dispatch(session, enqueue) == 1
    assert sent[-1] == f"outbox:{job.id}:{outbox.MAX_ATTEMPTS + 1}"


# ---------- sanctions ----------


async def sanction(api, headers, user_id, kind, days=None):
    return await api.post(
        f"/api/v1/moderation/users/{user_id}/sanctions",
        json={"kind": kind, "reason": "Repeated fake claims", "days": days},
        headers=headers,
    )


async def test_moderator_filing_suspension(api, signup, mod):
    user, user_id = await signup(USER)
    r = await sanction(api, mod[0], user_id, "filing_suspended", days=30)
    assert r.status_code == 200 and r.json()["kind"] == "filing_suspended"
    ids = await evidence_ids(api, user, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": OTHER})
    r = await api.post("/api/v1/claims", json=body, headers=user)
    assert r.json()["error"]["code"] == "filing_suspended"

    lookups = (await sanction(api, mod[0], user_id, "lookups_suspended")).json()
    r = await api.post(
        f"/api/v1/moderation/sanctions/{lookups['id']}/lift",
        json={"reason": "Appeal accepted"},
        headers=mod[0],
    )
    assert r.json()["lifted_at"] is not None


async def test_moderator_limits(api, signup, mod, admin):
    _, user_id = await signup(USER)
    assert (await sanction(api, mod[0], user_id, "account_suspended")).json()["error"][
        "code"
    ] == "admin_only"
    assert (await sanction(api, mod[0], admin[1], "filing_suspended")).json()["error"][
        "code"
    ] == "admin_only"
    assert (await sanction(api, mod[0], mod[1], "filing_suspended")).json()["error"][
        "code"
    ] == "self_sanction"


async def test_lookup_suspension_spares_self_check(api, signup, mod):
    user, user_id = await signup(USER)
    await sanction(api, mod[0], user_id, "lookups_suspended")
    r = await api.post("/api/v1/lookup/phone", json={"phone": OTHER}, headers=user)
    assert r.json()["error"]["code"] == "lookups_suspended"
    r = await api.post("/api/v1/lookup/phone", json={"phone": USER}, headers=user)
    assert r.status_code == 200 and r.json()["is_self"] is True


async def test_account_suspension_and_expiry(api, signup, admin, session, sms):
    user, user_id = await signup(USER)
    r = await sanction(api, admin[0], user_id, "account_suspended", days=7)
    assert r.status_code == 200
    sanction_id = r.json()["id"]
    assert (await api.get("/api/v1/me", headers=user)).status_code == 401  # signed out
    await api.post("/api/v1/auth/otp/request", json={"phone": USER})
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": USER, "code": sms.last_code()})
    assert r.status_code == 200  # a suspended account can still reply and appeal
    suspended = {"Authorization": f"Bearer {r.json()['access_token']}"}
    r = await api.post(
        "/api/v1/appeals",
        json={
            "target_type": "sanction",
            "target_id": sanction_id,
            "text": "These claims were real, here are the delivery slips.",
        },
        headers=suspended,
    )
    assert r.status_code == 201, r.text
    assert len((await api.get("/api/v1/me/appeals", headers=suspended)).json()) == 1

    # Time passes: the suspension ends and the account comes back.
    await session.execute(
        update(UserSanction).values(ends_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    assert await end_expired_account_suspensions(session) == 1
    await session.commit()
    await api.post("/api/v1/auth/otp/request", json={"phone": USER})
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": USER, "code": sms.last_code()})
    assert r.status_code == 200


async def test_staff_user_profile(api, signup, mod):
    user, user_id = await signup(USER)
    ids = await evidence_ids(api, user, *DIFFERENT_PRODUCT)
    await api.post(
        "/api/v1/claims",
        json=claim_body(ids, target={"type": "phone", "value": OTHER}),
        headers=user,
    )
    body = (await api.get(f"/api/v1/moderation/users/{user_id}", headers=mod[0])).json()
    assert body["claims_filed"] == {"submitted": 1}
    assert body["active_sanctions"] == []
