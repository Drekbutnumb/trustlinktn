import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-prep-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import config
from panel.screens import prep

REPO = Path("/home/who/code/trustlinktn")
DATA = json.loads((Path(__file__).resolve().parents[1] / "data" / "questions.json").read_text(encoding="utf-8"))


class QuestionsFile(unittest.TestCase):
    def test_shape(self):
        self.assertTrue(25 <= len(DATA) <= 40)
        self.assertEqual(len({q["id"] for q in DATA}), len(DATA))
        for q in DATA:
            self.assertIn(q["topic"], prep.TOPICS)
            for key in ("q", "a"):
                for lang in ("fr", "en"):
                    self.assertTrue(q[key][lang].strip())
            self.assertTrue(q["draft"])
            self.assertTrue((REPO / q["source"]).is_file(), q["source"])


class Isolated(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="prep-var-"))
        self.old = config.VAR
        config.VAR = self.tmp

    def tearDown(self):
        config.VAR = self.old

    def test_merge_and_edit(self):
        qid = DATA[0]["id"]
        res = prep.post(None, "/api/prep/answer", {"id": qid, "a": {"fr": "x", "en": "y"}})
        self.assertTrue(res["ok"])
        new = prep.post(None, "/api/prep/new", {"q": {"fr": "Une question ?"}, "topic": "ai"})
        rows = prep.get(None, "/api/prep/questions", {})["questions"]
        self.assertEqual(len(rows), len(DATA) + 1)
        first = next(r for r in rows if r["id"] == qid)
        self.assertEqual(first["a"]["fr"], "x")
        self.assertFalse(first["draft"])
        self.assertEqual(first["q"], DATA[0]["q"])
        self.assertEqual(first["card"]["box"], 1)
        self.assertTrue(any(r["id"] == new["id"] for r in rows))

    def test_unknown_and_empty(self):
        self.assertEqual(prep.post(None, "/api/prep/answer", {"id": "nope", "a": {"fr": "x"}})["error"], "bad_request")
        self.assertEqual(prep.post(None, "/api/prep/answer", {"id": DATA[0]["id"], "a": {}})["error"], "bad_request")
        self.assertEqual(prep.post(None, "/api/prep/review", {"id": "nope", "knew": True})["error"], "bad_request")

    def test_review_endpoint(self):
        qid = DATA[0]["id"]
        for expect in (2, 3, 4, 5, 5):
            self.assertEqual(prep.post(None, "/api/prep/review", {"id": qid, "knew": True})["card"]["box"], expect)
        card = prep.post(None, "/api/prep/review", {"id": qid, "knew": False})["card"]
        self.assertEqual(card["box"], 1)
        self.assertEqual(card["seen"], 6)
        rows = prep.get(None, "/api/prep/questions", {})["questions"]
        self.assertEqual(next(r for r in rows if r["id"] == qid)["card"]["seen"], 6)


class Leitner(unittest.TestCase):
    def test_rules(self):
        self.assertEqual(prep.review_box({}, True, 1.0), {"box": 2, "seen": 1, "last": 1.0})
        self.assertEqual(prep.review_box({"box": 5, "seen": 3}, True, 2.0)["box"], 5)
        self.assertEqual(prep.review_box({"box": 4, "seen": 3}, False, 2.0)["box"], 1)


class MapData(unittest.TestCase):
    def test_boxes(self):
        keys = {b["key"] for b in prep.MAP["boxes"]}
        self.assertEqual(len(keys), len(prep.MAP["boxes"]))
        for b in prep.MAP["boxes"]:
            self.assertTrue((REPO / b["folder"]).exists(), b["folder"])
            self.assertTrue(b["atlas"].startswith("map-") and b["atlas"].endswith(".md"))
            if b["piece"] is not None:
                self.assertIn(b["piece"], config.BY_KEY)
            self.assertLessEqual(b["x"] + b["w"], prep.MAP["size"]["w"])
            self.assertLessEqual(b["y"] + b["h"], prep.MAP["size"]["h"])
        for a in prep.MAP["arrows"]:
            self.assertIn(a["from"], keys)
            self.assertIn(a["to"], keys)

    def test_get_map(self):
        self.assertIs(prep.get(None, "/api/prep/map", {}), prep.MAP)
        self.assertIsNone(prep.get(None, "/api/prep/other", {}))


if __name__ == "__main__":
    unittest.main()
