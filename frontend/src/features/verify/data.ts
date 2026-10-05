/**
 * The Vérifier page's lists, as data (a sample, a step or a section is one more item).
 * Words live in `messages/verify-*.json`; here only codes, icons and values.
 */
import type { IconName } from "@/components/ui";
import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";

/** "Essayer :" (the demo seed's inputs: store links are public, the number is a demo persona). */
export const SAMPLES: readonly { key: "store" | "number" | "verified"; value: string }[] = [
  { key: "store", value: DEMO_STORES.corroborated },
  { key: "number", value: DEMO_NUMBERS.anyTunisian },
  { key: "verified", value: DEMO_STORES.resolved },
];

/** How it works (drawing: 01 COLLER, 02 RASSEMBLER, 03 DÉCIDER). */
export const HOW: readonly { key: "paste" | "gather" | "decide"; icon: IconName }[] = [
  { key: "paste", icon: "search" },
  { key: "gather", icon: "sparkles" },
  { key: "decide", icon: "verify" },
];

/** What the scan gathers, in order (the steps light up one after the other). */
export const SCAN_STEPS = {
  store: ["identity", "reports", "answers", "photos", "orders"],
  phone: ["identity", "reports", "private"],
} as const;

/** The facts a check summarises (`GET /me/checks` `summary` codes), each with its own words. */
export const SUMMARY_CODES = [
  "reviewed_claims",
  "under_review",
  "public_disputes",
  "answered",
  "settled",
  "confirmed_orders",
  "photos_elsewhere",
] as const;
