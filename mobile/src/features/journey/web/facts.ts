// SYNCED FROM frontend/src/features/journey/facts.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
import { DEMO_NUMBERS, withoutCountryCode } from "@/lib/demo";

/**
 * Values drawn inside the mini demos of the "Comment on vérifie" cards.
 *
 * They are the illustrative values of the approved drawing
 * (docs/design/landing-desktop.dc.html), not live data: the demo boxes are
 * decorative (aria-hidden) and never show real evidence. The wording that
 * goes with them lives in messages/*.json under journey.demo.*.
 */
export const JOURNEY_DEMO = {
  /** Receipt total, also the amount the AI extracts from the screenshot. */
  amount: "89,500 DT",
  /**
   * Chat number fragment highlighted by the extraction (fictional): the demo
   * number of `@/lib/demo` as it is written in a chat, "22 123 456".
   */
  number: withoutCountryCode(DEMO_NUMBERS.anyTunisian),
  /** Order date highlighted by the extraction. */
  date: "12/09",
  /**
   * Confidence of the AI file, in %: the width of the red bar, and the number
   * printed next to it and in the moderator's card (the messages
   * `journey.demo.confidence` and `journey.demo.fileFacts` take it as `{confidence}`).
   */
  confidence: 92,
  /** Deterministic checks ticked by the AI, in display order (journey.demo.checks.*). */
  checks: ["number", "amount", "unique"],
} as const;

export type JourneyCheckId = (typeof JOURNEY_DEMO.checks)[number];
