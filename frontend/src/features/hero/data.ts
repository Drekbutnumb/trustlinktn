/**
 * Hero feature — the lists of the drawing. Adding an item here (and its label
 * in messages/*.json where one is needed) is all it takes.
 */
import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";
import { ANCHORS } from "@/lib/routes";

import type { ScanMode } from "./types";

/** Names rotating in the live eyebrow, in order (labels under `hero.platforms.*`). */
export const LIVE_PLATFORMS = [
  "facebook",
  "instagram",
  "tiktok",
  "tayara",
  "numbers",
  "ai",
] as const;
export type LivePlatform = (typeof LIVE_PLATFORMS)[number];

/** Drawing: the eyebrow moves to the next name every 2.2 s. */
export const LIVE_ROTATE_MS = 2200;

/** The two modes of the switch, in order (labels under `hero.mode.*`). */
export const SCAN_MODES = ["buyer", "store"] as const;
export const DEFAULT_SCAN_MODE: ScanMode = "buyer";

/**
 * Typewriter samples cycling in the empty box, per mode. Identifiers, not
 * translated (they are the same in every language). The store link and the
 * numbers are the demo seed's (`@/lib/demo`, shared with the console's example
 * chips and the role cards); the last two only show the shape of a short link
 * and of a marketplace listing, as in the drawing.
 */
export const SCAN_SAMPLES: Record<ScanMode, readonly string[]> = {
  buyer: [
    DEMO_STORES.resolved,
    DEMO_NUMBERS.anyTunisian,
    "vm.tiktok.com/ZMabc123",
    "tayara.tn/item/…",
  ],
  store: [DEMO_NUMBERS.buyerWithRefusals],
};

/**
 * "Pourquoi ?" points at the "Comment on vérifie" section of the landing page
 * (its id is `ANCHORS.verify` in `@/lib/routes`; the link sits on the same page).
 * (The "Créer un compte →" link reads `ROUTES.signUp` from `@/lib/routes`.)
 */
export const WHY_HREF = `#${ANCHORS.verify}`;
