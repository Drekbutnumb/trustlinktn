import os
import sys
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-demo-"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from panel import demo, relay

SAMPLE = """# Demo script

## Scenarios (each ~1-2 min)

1. **Store checks a buyer**: as `chic_owner`, open `/dashboard/orders` then `POST /orders` and `/api/v1/x`.
   - more text with `/orders/<id>?as=store` and `/me/counters`.
2. **Admin**: `/admin/stats` as `admin`.

## Phone app scenes
- **P2 Check before paying** (as `buyer_amira`): `/check`.

## Moderator scenes
- **M1 The queue**: open `/moderation/claims`.

## Talking points
Plain text without items.
"""

KEYS = {"chic_owner", "admin", "buyer_amira", "moderator"}
ROOTS = {"dashboard", "orders", "check", "moderation"}


class Script(unittest.TestCase):
    def setUp(self):
        self.sections = demo.parse_script(SAMPLE, KEYS, ROOTS)
        self.items = {i["number"]: i for s in self.sections for i in s["items"]}

    def test_sections_without_items_are_dropped(self):
        self.assertEqual([s["title"] for s in self.sections], ["Scenarios (each ~1-2 min)", "Phone app scenes", "Moderator scenes"])

    def test_personas_and_real_website_pages(self):
        one = self.items["1"]
        self.assertEqual(one["personas"], ["chic_owner"])
        self.assertEqual(one["pages"], ["/dashboard/orders", "/orders/<id>?as=store"])
        self.assertEqual(self.items["2"]["pages"], [])

    def test_phone_and_moderator_defaults(self):
        self.assertTrue(self.items["P2"]["phone"])
        self.assertEqual(self.items["M1"]["personas"], ["moderator"])


class Links(unittest.TestCase):
    def test_staff_go_to_the_moderator_relay(self):
        url = demo.open_url("moderator", "/moderation/claims")
        self.assertIn(f":{relay.ACTORS['moderator']['port']}/__panel/login?key=moderator", url)
        self.assertTrue(url.endswith(relay.TOKEN))

    def test_placeholder_pages_fall_back_to_the_first_page(self):
        url = demo.open_url("admin", "/orders/<id>")
        self.assertIn("next=/moderation/claims", url)


class Files(unittest.TestCase):
    def test_only_allowed_folders_and_types(self):
        self.assertIsNone(demo.resolve_file("/files/docs/../../.env"))
        self.assertIsNone(demo.resolve_file("/files/docs/%2e%2e/%2e%2e/.env"))
        self.assertIsNone(demo.resolve_file("/files/docs/demo-script.md"))
        self.assertIsNone(demo.resolve_file("/etc/passwd"))
        self.assertIsNotNone(demo.resolve_file("/presentation/TrustLinkTN-presentation.html"))


class Guards(unittest.TestCase):
    def test_skip_wait_checks_its_input(self):
        self.assertEqual(demo.skip_wait("1; drop table", "passed")["error"], "bad_input")
        self.assertEqual(demo.skip_wait("01a21853-b835-7f6f-8428-50736629f578", "never")["error"], "bad_input")

    def test_jump_needs_the_word(self):
        self.assertEqual(demo.jump("x", "oui")["word"], "SCENE")

    def test_story_refuses_unknown_photos(self):
        self.assertEqual(demo.new_claim("buyer_amira", "x", "t", "t", "../../.env")["error"], "photo")


if __name__ == "__main__":
    unittest.main()
