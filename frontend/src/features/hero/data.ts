import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";
import { ANCHORS } from "@/lib/routes";

import type { ScanMode } from "./types";

export const LIVE_PLATFORMS = [
  "facebook",
  "instagram",
  "tiktok",
  "tayara",
  "numbers",
  "ai",
] as const;
export type LivePlatform = (typeof LIVE_PLATFORMS)[number];

export const LIVE_ROTATE_MS = 2200;

export const SCAN_MODES = ["buyer", "store"] as const;
export const DEFAULT_SCAN_MODE: ScanMode = "buyer";

export const SCAN_SAMPLES: Record<ScanMode, readonly string[]> = {
  buyer: [
    DEMO_STORES.resolved,
    DEMO_NUMBERS.anyTunisian,
    "vm.tiktok.com/ZMabc123",
    "tayara.tn/item/…",
  ],
  store: [DEMO_NUMBERS.buyerWithRefusals],
};

export const WHY_HREF = `#${ANCHORS.verify}`;
