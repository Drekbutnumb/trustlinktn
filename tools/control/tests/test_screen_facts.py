import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-facts-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import appapi, stage, system
from panel.screens import facts

CID = "01a2185f-ab75-7079-86a6-06e90e890527"
EID = "26cd7765-9b78-4788-b165-87c5e4ae19f5"
USER = "11111111-1111-4111-8111-111111111111"


class FakeDb:
    def __init__(self, answers=None):
        self.sql = []
        self.answers = answers or {}

    def __call__(self, sql, timeout=15):
        self.sql.append(sql)
        for needle, out in self.answers.items():
            if needle in sql:
                return system.Result(0, json.dumps(out), "", 0.0)
        return system.Result(0, "[]", "", 0.0)


class FactsTests(unittest.TestCase):
    def setUp(self):
        self.orig = (system.psql, appapi.as_persona, stage.personas)
        stage.personas = lambda: [{"key": "buyer_amira", "label": "Amira (buyer)", "kind": "buyer", "role": "buyer", "user_id": USER}]

    def tearDown(self):
        system.psql, appapi.as_persona, stage.personas = self.orig

    def test_bad_ids_build_no_sql(self):
        db = FakeDb()
        system.psql = db
        for bad in ["", "x", CID + "'; drop table claims;--", "../../etc", None, CID[:-1]]:
            self.assertEqual(facts.story(bad), {"error": "bad_id"})
            self.assertEqual(facts.evidence(bad), {"error": "bad_id"})
        self.assertEqual(facts.tier("a b;c"), {"error": "bad_store"})
        self.assertEqual(facts.claims_list("x;y"), {"error": "bad_search"})
        self.assertEqual(db.sql, [])

    def test_good_id_is_lowercased_and_used(self):
        db = FakeDb({"FROM claims WHERE id": {"created_t": 1.0, "status": "x", "visibility": "public"}})
        system.psql = db
        facts.story(CID.upper())
        self.assertTrue(all(CID in s for s in db.sql if "claim_entries" in s or "WHERE id" in s))

    def test_story_sorted_and_labels(self):
        claim = {"created_t": 100.0, "direction": "buyer_to_seller", "status": "submitted", "visibility": "private", "reviewed_t": 400.0}
        entries = [
            {"author_user_id": None, "role": "respondent", "entry_type": "response", "round": 1, "status": "visible", "t": 300.0},
            {"author_user_id": USER, "role": "claimant", "entry_type": "opening", "round": 0, "status": "visible", "t": 150.0},
        ]
        evidence = [{"uploader_user_id": "other", "kind_code": "photo", "status": "uploaded", "processing_status": "done", "t": 120.0}]
        jobs = [{"job_type": "claim.approved", "attempts": 1, "t": 200.0, "dispatched_t": 250.0}]
        notes = [{"user_id": None, "kind": "claim.approved", "t": 210.0}]
        audits = [{"actor_id": USER, "action": "claim.approve", "target_type": "claim", "t": 50.0}]
        out = facts.story_events(CID, claim, entries, evidence, [], jobs, notes, audits)
        times = [e["at"] for e in out]
        self.assertEqual(times, sorted(times))
        self.assertEqual(out[0]["kind"], "audit")
        by = {(e["kind"], e["label"]): e for e in out}
        self.assertEqual(by[("entry", "opening")]["who"], "Amira (buyer)")
        self.assertEqual(by[("entry", "response")]["who"], "Boutique")
        self.assertEqual(by[("evidence", "photo")]["who"], "autre compte")
        self.assertEqual(by[("notification", "claim.approved")]["who"], "autre compte")

    def test_who_of_directions(self):
        self.assertEqual(facts.who_of(None, "claimant", "seller_to_buyer"), "Boutique")
        self.assertEqual(facts.who_of(None, "respondent", "seller_to_buyer"), "Acheteur")
        self.assertEqual(facts.who_of(None, "respondent", "to_delivery"), "Transporteur")
        self.assertEqual(facts.who_of(None, "moderator", None), "Modérateur")
        self.assertEqual(facts.who_of("zzz", None, None), "autre compte")

    def test_story_has_no_entry_text(self):
        system.psql = FakeDb({"FROM claims WHERE id": {"created_t": 1.0}})
        facts.story(CID)
        for s in system.psql.sql:
            self.assertNotRegex(s, r"(SELECT|,)\s+(ce\.)?text\b")

    def test_evidence_drops_phone_and_email(self):
        raw = {
            "evidence": {
                "id": EID,
                "kind": "chat_screenshot",
                "mime": "image/jpeg",
                "phone": "+21655634233",
                "email": "a@b.tn",
                "status": "uploaded",
            },
            "metadata": {"exif": {}, "has_gps": False, "format": "JPEG"},
            "reading": {
                "text": "appelez +216 55 634 233 ou a@b.tn merci",
                "sources": ["ocr/rapid"],
                "phones": ["+21655634233"],
                "handles": ["@x"],
            },
            "cited": [{"check": "target_in_evidence", "kind": "store", "quote": "tel 55634233"}],
            "preview_url": "http://127.0.0.1:8333/x",
            "published_url": None,
            "redactions": [{"kind": "name", "status": "suggested"}],
            "claim_id": CID,
        }
        appapi.as_persona = lambda persona, method, path, body=None: raw
        out = facts.evidence(EID)
        dumped = json.dumps(out, ensure_ascii=False)
        for secret in ["+21655634233", "55634233", "a@b.tn", "8333", "preview_url"]:
            self.assertNotIn(secret, dumped)
        self.assertEqual(out["ocr"]["counts"]["numbers"], 1)
        self.assertEqual(out["redactions"], {"name/suggested": 1})

    def test_evidence_api_error(self):
        def boom(persona, method, path, body=None):
            raise appapi.ApiError(403, json.dumps({"error": {"code": "original_reason_required"}}))

        appapi.as_persona = boom
        out = facts.evidence(EID)
        self.assertEqual(out["error"], "api")
        self.assertEqual(out["status"], 403)

    def test_tier_uses_staff_route_and_hides_phones_and_score(self):
        system.psql = FakeDb({"FROM store_details sd": {"name": "Mode Sfax", "slug": "mode-sfax", "claims_total": 3, "claim_id": CID}})
        seen = []

        def fake(persona, method, path, body=None):
            seen.append((persona, method, path))
            return {
                "score": 61.2,
                "tier": "disputed",
                "proposed_tier": None,
                "side": "seller",
                "score_version": "v2",
                "computed_at": "t",
                "owner_phone": "+21655634233",
                "breakdown": {
                    "score": 61.2,
                    "raw": 1.1,
                    "independent_groups": 2,
                    "reviewed": 2,
                    "claims": [1, 2],
                    "groups": [1],
                    "held_by": [],
                    "params": {},
                },
            }

        appapi.as_persona = fake
        out = facts.tier("https://trustlink.tn/stores/Mode-Sfax")
        self.assertEqual(seen, [("moderator", "GET", f"/api/v1/moderation/claims/{CID}/score")])
        dumped = json.dumps(out)
        self.assertNotIn("61.2", dumped)
        self.assertNotIn("owner_phone", dumped)
        self.assertNotIn("21655634233", dumped)
        self.assertEqual(out["tier"], "disputed")
        self.assertEqual(out["facts"]["independent_groups"], 2)
        self.assertIn("slug = 'mode-sfax'", system.psql.sql[0])

    def test_tier_without_claim(self):
        system.psql = FakeDb({"FROM store_details sd": {"name": "N", "slug": "n", "claims_total": 0, "claim_id": None}})
        self.assertEqual(facts.tier("n")["error"], "no_claim")

    def test_store_ref(self):
        self.assertEqual(facts.store_ref(CID), ("id", CID))
        self.assertEqual(facts.store_ref("http://x.tn/stores/ab-c/"), ("slug", "ab-c"))
        self.assertEqual(facts.store_ref("ab_c"), ("slug", "ab_c"))
        self.assertIsNone(facts.store_ref("a'b"))
        self.assertIsNone(facts.store_ref(""))

    def test_percentiles(self):
        self.assertIsNone(facts.percentile([], 50))
        self.assertEqual(facts.percentile([5], 95), 5.0)
        data = [float(i) for i in range(1, 101)]
        self.assertEqual(facts.percentile(data, 50), 50.5)
        self.assertEqual(facts.percentile(data, 95), 95.0)

    def test_speed_from_log_lines(self):
        lines = ["INFO: boot", "not json {"]
        lines += [json.dumps({"event": "request", "route": "GET /x", "ms": float(i)}) for i in range(1, 11)]
        lines += [json.dumps({"event": "other", "ms": 9999}), json.dumps({"event": "request", "ms": "bad"})]
        out = facts.speed_of_lines(lines)
        self.assertEqual(out["samples"], 10)
        self.assertEqual(out["p50"], 5.5)
        self.assertEqual(out["p95"], 9.6)

    def test_speed_keeps_last_500(self):
        lines = [json.dumps({"event": "request", "ms": 1000.0})] * 100
        lines += [json.dumps({"event": "request", "ms": 1.0})] * 500
        out = facts.speed_of_lines(lines)
        self.assertEqual(out["samples"], 500)
        self.assertEqual(out["p95"], 1.0)

    def test_claims_list_and_scrub(self):
        db = FakeDb({"FROM claims": [{"id": CID, "case_number": "TL-2026-0114", "title": "call 55 634 233 now", "status": "submitted"}]})
        system.psql = db
        out = facts.claims_list("TL-2026")
        self.assertEqual(out["claims"][0]["case_number"], "TL-2026-0114")
        self.assertNotIn("634", out["claims"][0]["title"])
        self.assertIn("LIMIT 30", db.sql[0])
        self.assertIn("'%TL-2026%'", db.sql[0])

    def test_ai_calls_limit_and_no_text(self):
        db = FakeDb({"FROM ai_predictions": [{"task": "claim_type", "source": "internal", "model": "m", "latency_ms": 7}]})
        system.psql = db
        out = facts.ai_calls()
        self.assertEqual(len(out["calls"]), 1)
        self.assertIn("LIMIT 50", db.sql[0])
        self.assertNotIn("output", db.sql[0].replace("ORDER", ""))

    def test_get_routes(self):
        self.assertIsNone(facts.get(None, "/api/facts/nope", {}))
        self.assertEqual(facts.get(None, "/api/facts/story", {"id": ["bad"]}), {"error": "bad_id"})
        self.assertIsNone(facts.post(None, "/api/facts/story", {}))


if __name__ == "__main__":
    unittest.main()
