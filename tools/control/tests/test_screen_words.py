import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-words-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import journal, safety
from panel.screens import words

FR = {"common": {"appName": "TrustLinkTN", "ok": "Valider", "empty": ""}, "home": {"title": "Accueil é"}}
AR = {"common": {"appName": "TrustLinkTN", "ok": "تأكيد"}, "home": {"title": ""}}
EN = {"common": {"appName": "TrustLinkTN", "ok": "OK", "empty": ""}, "home": {"title": "Home"}, "extra": {"only": "En only"}}


def dumped(d):
    return json.dumps(d, indent=2, ensure_ascii=False) + "\n"


class WordsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="words-msgs-"))
        for lang, d in (("fr", FR), ("ar", AR), ("en", EN)):
            (self.tmp / f"{lang}.json").write_text(dumped(d), encoding="utf-8")
        self.patch = mock.patch.object(words, "MESSAGES_DIR", self.tmp)
        self.patch.start()
        words._current = None
        safety.set_freeze(False)

    def tearDown(self):
        self.patch.stop()
        safety.set_freeze(False)

    def read(self, lang):
        return (self.tmp / f"{lang}.json").read_text(encoding="utf-8")

    def test_flatten_and_missing(self):
        r = words.get_words({})
        keys = {x["key"]: x for x in r["rows"]}
        self.assertIn("extra.only", keys)
        self.assertEqual(keys["common.ok"]["missing"], [])
        self.assertEqual(keys["home.title"]["missing"], ["ar"])
        self.assertEqual(sorted(keys["extra.only"]["missing"]), ["ar", "fr"])
        self.assertEqual(r["namespaces"], ["common", "extra", "home"])
        self.assertEqual(r["missing_counts"], {"fr": 2, "ar": 3, "en": 1})

    def test_filters(self):
        self.assertEqual([x["key"] for x in words.get_words({"ns": ["home"]})["rows"]], ["home.title"])
        miss = words.get_words({"missing": ["1"]})
        self.assertNotIn("common.ok", [x["key"] for x in miss["rows"]])
        self.assertEqual([x["key"] for x in words.get_words({"q": ["valider"]})["rows"]], ["common.ok"])
        self.assertEqual([x["key"] for x in words.get_words({"q": ["extra.on"]})["rows"]], ["extra.only"])

    def test_pagination(self):
        big = {"a": {f"k{i:03d}": "x" for i in range(250)}}
        (self.tmp / "fr.json").write_text(dumped(big), encoding="utf-8")
        r = words.get_words({"page": ["3"]})
        self.assertEqual((r["page"], r["pages"], len(r["rows"])), (3, 3, 55))
        self.assertEqual(len(words.get_words({})["rows"]), 100)

    def test_set_keeps_file_identical(self):
        before = self.read("fr")
        res = words.set_word({"key": "common.ok", "lang": "fr", "value": "Confirmer"})
        self.assertTrue(res["ok"])
        after = self.read("fr")
        diff = [(a, b) for a, b in zip(before.splitlines(), after.splitlines(), strict=True) if a != b]
        self.assertEqual(len(diff), 1)
        self.assertIn("Confirmer", diff[0][1])
        self.assertEqual(after.replace("Confirmer", "Valider"), before)
        self.assertTrue(after.endswith("}\n"))
        self.assertEqual(self.read("ar"), dumped(AR))
        self.assertEqual(journal.tail(1)[0]["action"], "words common.ok [fr]")

    def test_create_missing_in_one_language(self):
        res = words.set_word({"key": "extra.only", "lang": "fr", "value": "Seulement"})
        self.assertTrue(res["ok"])
        fr = json.loads(self.read("fr"))
        self.assertEqual(fr["extra"]["only"], "Seulement")
        self.assertEqual(fr["common"], FR["common"])
        self.assertEqual(self.read("fr"), dumped(fr))

    def test_refuses_unknown(self):
        for body in (
            {"key": "nope.x", "lang": "fr", "value": "a"},
            {"key": "common", "lang": "fr", "value": "a"},
            {"key": "common.ok", "lang": "de", "value": "a"},
            {"key": "common.ok", "lang": "fr", "value": 3},
            {"key": "", "lang": "fr", "value": "a"},
        ):
            self.assertFalse(words.set_word(body)["ok"], body)
        self.assertEqual(self.read("fr"), dumped(FR))

    def test_refuses_unstable_format(self):
        (self.tmp / "fr.json").write_text(json.dumps(FR), encoding="utf-8")
        res = words.set_word({"key": "common.ok", "lang": "fr", "value": "x"})
        self.assertEqual(res["error"], "format")

    def test_frozen(self):
        safety.set_freeze(True)
        res = words.set_word({"key": "common.ok", "lang": "fr", "value": "Zzz"})
        self.assertEqual(res["error"], "frozen")
        self.assertEqual(self.read("fr"), dumped(FR))
        for step in ("merge", "sync", "words"):
            with mock.patch.object(words.subprocess, "Popen") as popen:
                self.assertEqual(words.run_step({"step": step})["error"], "frozen")
                popen.assert_not_called()

    def test_commands(self):
        self.assertEqual(words.STEPS["merge"]["cmd"], ["node", "scripts/merge-messages.mjs"])
        self.assertEqual(words.STEPS["sync"]["cmd"], ["pnpm", "sync"])
        self.assertEqual(words.STEPS["words"]["cmd"], ["pnpm", "words"])
        self.assertEqual(words.STEPS["check"]["cmd"], ["pnpm", "check"])
        self.assertTrue(str(words.step_cwd("merge")).endswith("frontend"))
        self.assertTrue(str(words.step_cwd("sync")).endswith("mobile"))
        self.assertEqual(words.run_step({"step": "rm"})["error"], "bad_step")

    def test_run_one_at_a_time_and_exit_code(self):
        calls = []

        class Proc:
            pid = 1

            def wait(self):
                return 3

        def fake(cmd, **kw):
            calls.append((cmd, kw["cwd"]))
            return Proc()

        with mock.patch.object(words.subprocess, "Popen", fake), mock.patch.object(words.threading, "Thread"):
            first = words.run_step({"step": "sync"})
            self.assertTrue(first["ok"])
            second = words.run_step({"step": "check"})
            self.assertEqual(second["error"], "busy")
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0][0], ["pnpm", "sync"])
            run = words._current
            words._watch(run, Proc())
        info = words.get(None, "/api/words/run", {})["run"]
        self.assertFalse(info["running"])
        self.assertEqual(info["code"], 3)
        self.assertEqual(info["lines"][0], "$ pnpm sync")
        with mock.patch.object(words.subprocess, "Popen", fake), mock.patch.object(words.threading, "Thread"):
            self.assertTrue(words.run_step({"step": "check"})["ok"])


if __name__ == "__main__":
    unittest.main()
