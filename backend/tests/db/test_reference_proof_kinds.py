"""GET /reference names the evidence kinds a proof of purchase may be (the Vérifier page's
"Ajouter une preuve d'achat" window builds its choices from it, never from a hardcoded list)."""

from app.models.system import Setting
from app.services.settings import default_of


async def test_reference_lists_the_proof_of_purchase_kinds(api):
    r = await api.get("/api/v1/reference")
    assert r.status_code == 200, r.text
    body = r.json()
    kinds = body["rating_proof_kinds"]
    assert kinds == list(default_of("rating_proof_kinds"))
    assert "purchase_receipt" in kinds
    # each one is an evidence kind an upload accepts
    assert set(kinds) <= {k["code"] for k in body["evidence_kinds"]}


async def test_reference_follows_the_setting(api, session):
    session.add(Setting(key="rating_proof_kinds", value=["purchase_receipt", "chat_screenshot"]))
    await session.commit()
    r = await api.get("/api/v1/reference")
    assert r.status_code == 200, r.text
    assert r.json()["rating_proof_kinds"] == ["purchase_receipt", "chat_screenshot"]
