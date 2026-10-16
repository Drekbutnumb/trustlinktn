/**
 * Everything that is a list in the drawing, as data: adding one = adding one item
 * (and its strings under `console.*` in messages/{fr,ar,en}.json).
 *
 * Icons are names of the shared table (`ICONS` in `@/components/ui`: the drawing's own
 * 24 x 24 stroke paths, drawn by `Icon`), so the console looks exactly like the approved page.
 */
import type { IconName } from "@/components/ui";
import { TIERS, type Tier } from "@/lib/api";
import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";
import { addReceiptHref, ROUTES, scanReportHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";

import type { ReportView, ScanMode, ScanStepId } from "./types";

/* ------------------------------------------------------------------ */
/* Timing (drawing: 4 steps x 520 ms, result 400 ms after the last)    */
/* ------------------------------------------------------------------ */

export const STEP_MS = 520;
export const SETTLE_MS = 400;
export const STEP_COUNT = 4;
/** The scanning theatre never ends before this, even when the API is faster. */
export const MIN_THEATRE_MS = STEP_MS * STEP_COUNT + SETTLE_MS;
/**
 * A step must stay active this long before the live region names it: shorter than
 * `STEP_MS`, so every step of a normal theatre is announced, long enough for a burst of
 * ticks (a background tab catching up) to announce only the step it lands on.
 */
export const STEP_ANNOUNCE_MS = 300;
/** Count-up of the fact tiles: 0.22 s per unit after a 0.25 s pause (drawing). */
export const COUNT_UP_UNIT_S = 0.22;
export const COUNT_UP_DELAY_S = 0.25;

/* ------------------------------------------------------------------ */
/* Routes the console links to (paths from src/lib/routes.ts)          */
/* ------------------------------------------------------------------ */

/** Which route each console action goes to; the paths themselves are spelled in `@/lib/routes`. */
export const CONSOLE_ROUTES = {
  signUp: ROUTES.signUp,
  signIn: ROUTES.signIn,
  /**
   * "Vérifier un numéro" (api map 5.8) and, for a verified store, the buyer check (api map 6.5:
   * the same `POST /lookup/phone`, the backend decides what the caller sees). The number is
   * typed there, never carried in the URL.
   */
  checkNumber: ROUTES.check,
  /** Store gate, signed in without a verified store: "Vérifier ma boutique" (api map 6.1). */
  storeVerification: ROUTES.setup,
  /**
   * "Vous avez commandé ici ? Ajoutez votre reçu": the store's full report with the proof-of-purchase
   * window open (`POST /ratings` with a receipt photo, api map 5.6). Store links only.
   */
  addReceipt: addReceiptHref,
  /** "Déposez une réclamation" / "Envoyer une capture" (api map 5.4, file a claim). */
  fileClaim: ROUTES.newClaim,
  /**
   * "Rapport complet": the full scanner page. Store links are public, so the
   * link may travel in the query (numbers never do: api map 2.7).
   */
  fullReport: scanReportHref,
} as const;

/* ------------------------------------------------------------------ */
/* Idle: the four checks per mode                                      */
/* ------------------------------------------------------------------ */

export type BuyerCheckId = "verified" | "identity" | "photos" | "replies";
export type StoreCheckId = "reviewed" | "stores" | "fields" | "verified";

/** Strings: `console.checks.<mode>.<id>.{title,text}`. */
export type CheckDef =
  | { mode: "buyer"; id: BuyerCheckId; icon: IconName }
  | { mode: "store"; id: StoreCheckId; icon: IconName };

export const BUYER_CHECKS: readonly CheckDef[] = [
  { mode: "buyer", id: "verified", icon: "shieldCheck" },
  { mode: "buyer", id: "identity", icon: "link" },
  { mode: "buyer", id: "photos", icon: "image" },
  { mode: "buyer", id: "replies", icon: "message" },
];

export const STORE_CHECKS: readonly CheckDef[] = [
  { mode: "store", id: "reviewed", icon: "shield" },
  { mode: "store", id: "stores", icon: "store" },
  { mode: "store", id: "fields", icon: "calendar" },
  { mode: "store", id: "verified", icon: "lock" },
];

export function checksFor(mode: ScanMode): readonly CheckDef[] {
  return mode === "store" ? STORE_CHECKS : BUYER_CHECKS;
}

/* ------------------------------------------------------------------ */
/* Idle: "Essayer :" examples (inputs from the demo seed: @/lib/demo)  */
/* ------------------------------------------------------------------ */

export type ExampleId = "reportedStore" | "newStore" | "aNumber" | "buyerNumber";

export interface ExampleDef {
  id: ExampleId;
  input: string;
  /**
   * The input is a party of the demo seed that has reports on record (a store or a
   * buyer's number). Reported parties are never listed, suggested or ranked
   * (lookup-only), and a full number the visitor did not type is never shown (api map
   * 2.7): such a chip is a one-item suggestion, so its input must be fictional seed
   * data (`e2e/fixtures.ts` `demo.*`) and its label must carry the locale's
   * `common.demo` word ("boutique signalée (démo)", "un numéro d'acheteur (démo)").
   * `data.test.ts` checks the flag and the label in the three catalogs.
   */
  seedReported?: true;
}

/** Buyer mode: the corroborated demo store, a store outside the seed, a number. */
export const BUYER_EXAMPLES: readonly ExampleDef[] = [
  { id: "reportedStore", input: DEMO_STORES.corroborated, seedReported: true },
  { id: "newStore", input: DEMO_STORES.unknown },
  { id: "aNumber", input: DEMO_NUMBERS.anyTunisian },
];

/**
 * Store mode: the buyer_problem persona of the seed (2 refused parcels). It only opens
 * the store gate here (no lookup is sent), but the chip still puts a reported buyer's
 * full number on screen, so it is marked as demo data like the reported store.
 */
export const STORE_EXAMPLES: readonly ExampleDef[] = [
  { id: "buyerNumber", input: DEMO_NUMBERS.buyerWithRefusals, seedReported: true },
];

export function examplesFor(mode: ScanMode): readonly ExampleDef[] {
  return mode === "store" ? STORE_EXAMPLES : BUYER_EXAMPLES;
}

/* ------------------------------------------------------------------ */
/* Scanning: the four steps                                            */
/* ------------------------------------------------------------------ */

export const SCAN_STEPS: readonly ScanStepId[] = ["platform", "identity", "ai", "ready"];

/* ------------------------------------------------------------------ */
/* Report: tiers table (what the console adds to the shared tier look)  */
/* ------------------------------------------------------------------ */

export interface TierDef {
  code: Tier;
  /**
   * Chip classes: the shared look of the tier (`TIER_LOOK` in `@/lib/tiers`: fill token +
   * readable text colour) plus the console's own extra (`chipExtraClassName`).
   */
  chipClassName: string;
  /** Tint of the level strip behind the chip. */
  stripClassName: string;
  icon: IconName;
  /** Which count the tier text talks about. */
  countOf: "reviewed" | "underReview" | "underFinalReview";
}

/** The console's part of a tier: the colour and the chip fill come from `@/lib/tiers`. */
interface ConsoleTier extends Pick<TierDef, "stripClassName" | "icon" | "countOf"> {
  /** Added to the shared chip classes (drawing: the red glow of "Signalements corroborés"). */
  chipExtraClassName?: string;
}

const NEUTRAL_STRIP = "border-line2 bg-input";

/** One row per backend tier: a new code in `TIERS` is a compile error here until it has one. */
const CONSOLE_TIERS: Record<Tier, ConsoleTier> = {
  no_reports: { stripClassName: NEUTRAL_STRIP, icon: "circleDash", countOf: "reviewed" },
  under_review: { stripClassName: NEUTRAL_STRIP, icon: "clock", countOf: "underReview" },
  under_final_review: {
    stripClassName: NEUTRAL_STRIP,
    icon: "clock",
    countOf: "underFinalReview",
  },
  disputed: { stripClassName: NEUTRAL_STRIP, icon: "bubbles", countOf: "reviewed" },
  single_report: { stripClassName: NEUTRAL_STRIP, icon: "oneLine", countOf: "reviewed" },
  multiple_reports: { stripClassName: NEUTRAL_STRIP, icon: "twoLines", countOf: "reviewed" },
  corroborated: {
    stripClassName: "border-red-line bg-red-bg",
    icon: "list",
    countOf: "reviewed",
    chipExtraClassName: "shadow-chip",
  },
  resolved: { stripClassName: NEUTRAL_STRIP, icon: "check", countOf: "reviewed" },
};

/**
 * The tiers in the API's order (`TIERS`). Chip colours are the shared tier look (the
 * level-map dots, tokens `--tier-*`): the red chip keeps white text (drawing), the
 * lighter hues take black text so both themes read, "Aucun signalement" included
 * (white on the drawing's `--faint` fill was 3.15:1 in dark mode).
 */
export const TIER_TABLE: readonly TierDef[] = TIERS.map((code) => {
  const { chipExtraClassName, ...own } = CONSOLE_TIERS[code];
  const chip = TIER_LOOK[code].chipClassName;
  return {
    code,
    chipClassName: chipExtraClassName ? `${chip} ${chipExtraClassName}` : chip,
    ...own,
  };
});

const TIER_BY_CODE = new Map(TIER_TABLE.map((t) => [t.code, t]));

/**
 * The console's row of a tier. There is no fallback row: a code without one throws instead
 * of showing another tier's chip. API values are narrowed to `Tier` once, by `asTier()` in
 * `view.ts` `mapLookup()`.
 */
export function tierDef(code: Tier): TierDef {
  const def = TIER_BY_CODE.get(code);
  if (!def) throw new Error(`Unknown tier: ${code}`);
  return def;
}

/* ------------------------------------------------------------------ */
/* Report: the four fact tiles                                         */
/* ------------------------------------------------------------------ */

export type TileId = "replies" | "orders" | "nameChanges" | "photos";

export interface TileValue {
  /** The number that counts up. */
  count: number;
  /** Text after the number (`/3` for "0/3"). */
  suffix?: string;
  /** Micro-bar fill, 0..1. */
  ratio: number;
}

export interface TileDef {
  id: TileId;
  icon: IconName;
  /** Bar colour class (drawing: muted, orange, amber, red). */
  barClassName: string;
  read: (view: ReportView) => TileValue;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * The drawing's tiles were: replies, linked numbers, name changes, reused photos.
 * `POST /lookup/store` does not expose linked numbers (the identity graph is
 * moderator-only, api map 8.10), so the second tile shows buyer-confirmed orders
 * instead (api map 3.1 lists it among the facts to show). Bars: replies keep a
 * 2 % hairline at zero (drawing), name changes fill 33 % per change (drawing),
 * orders 20 % per order, photos = the X of Y ratio.
 *
 * A ratio needs something to be measured against: with no reviewed report there is nothing
 * to answer (the replies tile then counts the reviewed reports, a plain `0`, never `0/0`),
 * and with no indexed photo nothing was compared. The labels (`labels.ts` `tileLabel`) and
 * the share text (`shareFacts`) follow the same rule, in this order.
 */
export const REPORT_TILES: readonly TileDef[] = [
  {
    id: "replies",
    icon: "message",
    barClassName: "bg-muted",
    read: (v) =>
      v.reviewed > 0
        ? {
            count: v.answered,
            suffix: `/${v.reviewed}`,
            ratio: Math.max(0.02, clamp01(v.answered / v.reviewed)),
          }
        : { count: 0, ratio: 0 },
  },
  {
    id: "orders",
    icon: "parcel",
    barClassName: "bg-orange",
    read: (v) => ({ count: v.ordersConfirmed, ratio: clamp01(v.ordersConfirmed * 0.2) }),
  },
  {
    id: "nameChanges",
    icon: "refresh",
    barClassName: "bg-amber",
    read: (v) => ({ count: v.nameChanges, ratio: clamp01(v.nameChanges * 0.33) }),
  },
  {
    id: "photos",
    icon: "image",
    barClassName: "bg-red",
    read: (v) => ({
      count: v.photosAlsoOnOtherStores,
      suffix: v.photosIndexed > 0 ? `/${v.photosIndexed}` : undefined,
      ratio: v.photosIndexed > 0 ? clamp01(v.photosAlsoOnOtherStores / v.photosIndexed) : 0,
    }),
  },
];

/* ------------------------------------------------------------------ */
/* Report: tabs                                                        */
/* ------------------------------------------------------------------ */

/**
 * The tabs of the report, in order (labels: `console.report.tabs.<id>`). `ConsoleReport` maps
 * this list and needs one panel per id (a missing panel is a compile error).
 */
export type ReportTabId = "facts" | "replies" | "history";
export const REPORT_TABS: readonly ReportTabId[] = ["facts", "replies", "history"];

/* ------------------------------------------------------------------ */
/* Claim statuses the console can name (api map 2.7)                   */
/* ------------------------------------------------------------------ */

export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
  "removed_by_moderation",
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export function isClaimStatus(code: string): code is ClaimStatus {
  return (CLAIM_STATUSES as readonly string[]).includes(code);
}

/**
 * Claim types and outcomes the console can name in the visitor's language
 * (`console.claimTypes.*`, `console.outcomes.*`). Codes are lookup-table rows
 * (admins add more): an unknown code falls back to the `GET /reference`
 * description, then to the code itself.
 */
export const KNOWN_CLAIM_TYPES = [
  "different_product",
  "wrong_variant",
  "preorder_not_delivered",
  "paid_not_received",
  "refused_on_delivery",
  "return_manipulation",
  "fake_listing",
] as const;

export type KnownClaimType = (typeof KNOWN_CLAIM_TYPES)[number];

export function isKnownClaimType(code: string): code is KnownClaimType {
  return (KNOWN_CLAIM_TYPES as readonly string[]).includes(code);
}

export const KNOWN_OUTCOMES = [
  "refunded",
  "replaced",
  "returned_refunded",
  "partially_compensated",
  "delivery_fee_paid",
  "misunderstanding",
  "unanswered",
  "not_contradicted",
  "contradicted",
  "dismissed",
  "dismissed_insufficient",
  "dismissed_out_of_scope",
  "dismissed_manipulated",
  "cash_remitted",
  "parcel_found",
] as const;

export type KnownOutcome = (typeof KNOWN_OUTCOMES)[number];

export function isKnownOutcome(code: string): code is KnownOutcome {
  return (KNOWN_OUTCOMES as readonly string[]).includes(code);
}

/** `preorder_not_delivered` -> `preorder not delivered` (last-resort label). */
export function humanizeCode(code: string): string {
  return code.replace(/[_-]+/g, " ").trim();
}

/* ------------------------------------------------------------------ */
/* Store gate: the blurred demo report behind the lock (drawing)       */
/* ------------------------------------------------------------------ */

export type StoreGateRowId = "refusedUnanswered" | "refusedSettled" | "delivered";
export type StoreGateResultId = "unanswered" | "settledReplied" | "confirmed";

export interface StoreGateRow {
  id: StoreGateRowId;
  /** Month shown in the blurred preview (decorative demo data, `aria-hidden`). */
  month: string;
  result: StoreGateResultId;
}

/** Numbers and months are the drawing's placeholders; the caption says "démonstration". */
export const STORE_GATE_DEMO = {
  reports: 2,
  delivered: 3,
  rows: [
    { id: "refusedUnanswered", month: "2026-09", result: "unanswered" },
    { id: "refusedSettled", month: "2026-07", result: "settledReplied" },
    { id: "delivered", month: "2026-05", result: "confirmed" },
  ] as readonly StoreGateRow[],
} as const;
