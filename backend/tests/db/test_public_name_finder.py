"""Person names written in a public dispute are masked without an AI provider (the local
finder of services/text_masking.py: known first names, particles, titles)."""

import uuid

from app.models.claims import Claim
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import staff
from tests.db.test_public_disputes import approve, file, get, write

API = "/api/v1"
OWNER, BUYER, MOD = "98765400", "22111100", "22000800"
STORY = (
    "Le livreur Mohamed Trabelsi m'a dit que le colis était parti. "
    "Sami Jaziri le gérant a gardé mon argent."
)


async def test_names_in_a_public_story_are_masked_without_an_ai(
    api, signup, session, verified_stores
):
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    buyer, _ = await signup(BUYER)
    mod, _ = await staff(signup, session, MOD)
    claim_id = await file(
        api,
        buyer,
        claim_body(
            await evidence_ids(api, buyer, *DIFFERENT_PRODUCT),
            text=STORY,
            target={"type": "profile", "value": store.url},
        ),
    )
    case = (await approve(api, mod, claim_id))["case_number"]
    claim = await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)
    assert not claim.public_names
    await write(
        api,
        owner,
        claim_id,
        "response",
        f"{store.current_handle} : M. Trabelsi a livré le colis, signé par Nour Ben Youssef.",
    )

    thread = (await get(api, f"{API}/public/disputes/{case}")).json()
    story = thread["story"]
    for name in ("Mohamed", "Trabelsi", "Sami", "Jaziri"):
        assert name not in story["text"]
    assert story["text"] == (
        "Le livreur ••• m'a dit que le colis était parti. ••• le gérant a gardé mon argent."
    )
    assert [m["kind"] for m in story["masks"]] == ["name", "name"]
    answer = next(e for e in thread["entries"] if e["side"] == "respondent")
    assert answer["text"]["text"] == (
        f"{store.current_handle} : M. ••• a livré le colis, signé par •••."
    )
    assert [m["kind"] for m in answer["text"]["masks"]] == ["name", "name"]

    preview = await api.post(
        f"{API}/claims/public-preview",
        json={"text": "السيد محمد الطرابلسي قال لي الكولي خرج، و Mme Ben Ali ما جاوبتش."},
        headers=buyer,
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["text"]["text"] == "السيد ••• قال لي الكولي خرج، و Mme ••• ما جاوبتش."
    assert preview.json()["masked_kinds"] == ["name"]
