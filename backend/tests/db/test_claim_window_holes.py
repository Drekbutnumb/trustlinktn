"""The claim window's holes (2026-10-16, package "claim-window"): the daily filing limit the window
shows ("Limite du jour atteinte", from `GET /me/claims/counts`), and the open-dispute notice that
names the other claim (its title and where it stands, for "Ouvrir ce litige")."""

from datetime import date, timedelta

from app.models.system import Setting
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

API = "/api/v1"
BUYER = "22111111"
TODAY = date.today()


async def counts(api, headers) -> dict:
    r = await api.get(f"{API}/me/claims/counts", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def file(api, headers, number: str, days_ago: int = 0):
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(
        ids,
        target={"type": "phone", "value": number},
        incident_date=(TODAY - timedelta(days=days_ago)).isoformat(),
    )
    return await api.post(f"{API}/claims", json=body, headers=headers)


async def test_the_daily_limit_is_counted_and_said(api, signup, session):
    session.add(Setting(key="claims_per_user_per_day", value=2))
    await session.commit()
    headers, _ = await signup(BUYER)
    start = await counts(api, headers)
    assert (start["filed_today"], start["claims_per_user_per_day"]) == (0, 2)
    assert start["limit_resets_in_seconds"] is None  # nothing filed: no window yet

    assert (await file(api, headers, "98765432")).status_code == 201
    one = await counts(api, headers)
    assert one["filed_today"] == 1 and 0 < one["limit_resets_in_seconds"] <= 86_400

    assert (await file(api, headers, "55123123")).status_code == 201
    assert (await counts(api, headers))["filed_today"] == 2  # the window says: limit reached

    r = await file(api, headers, "29510107")
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    # a refused attempt never shows more than the limit
    assert (await counts(api, headers))["filed_today"] == 2


async def test_a_refused_claim_does_not_count(api, signup):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    future = (TODAY + timedelta(days=3)).isoformat()
    body = claim_body(ids, target={"type": "phone", "value": "98765432"}, incident_date=future)
    r = await api.post(f"{API}/claims", json=body, headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_date"
    assert (await counts(api, headers))["filed_today"] == 0


async def test_the_open_dispute_notice_names_the_other_claim(api, signup):
    headers, _ = await signup(BUYER)
    first = await file(api, headers, "98765432", days_ago=6)
    assert first.status_code == 201, first.text
    r = await api.post(
        f"{API}/claims/open-check",
        json={"target": {"type": "phone", "value": "98765432"}},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    notice = r.json()["open_dispute"]
    assert notice["claim_id"] == first.json()["id"]
    assert notice["title"] == first.json()["title"] and notice["status"] == "submitted"
    # a private target has no public code
    assert notice["case_number"] is None
