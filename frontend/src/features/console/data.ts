import type { IconName } from "@/components/ui";
import { TIERS, type Tier } from "@/lib/api";
import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";
import { addReceiptHref, ROUTES, scanReportHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";

import type { ReportView, ScanMode, ScanStepId } from "./types";

export const STEP_MS = 520;
export const SETTLE_MS = 400;
export const STEP_COUNT = 4;
export const MIN_THEATRE_MS = STEP_MS * STEP_COUNT + SETTLE_MS;
export const STEP_ANNOUNCE_MS = 300;
export const COUNT_UP_UNIT_S = 0.22;
export const COUNT_UP_DELAY_S = 0.25;

export const CONSOLE_ROUTES = {
  signUp: ROUTES.signUp,
  signIn: ROUTES.signIn,
  checkNumber: ROUTES.check,
  storeVerification: ROUTES.setup,
  addReceipt: addReceiptHref,
  fileClaim: ROUTES.newClaim,
  fullReport: scanReportHref,
} as const;

export type BuyerCheckId = "verified" | "identity" | "photos" | "replies";
export type StoreCheckId = "reviewed" | "stores" | "fields" | "verified";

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

export type ExampleId = "reportedStore" | "newStore" | "aNumber" | "buyerNumber";

export interface ExampleDef {
  id: ExampleId;
  input: string;
  seedReported?: true;
}

export const BUYER_EXAMPLES: readonly ExampleDef[] = [
  { id: "reportedStore", input: DEMO_STORES.corroborated, seedReported: true },
  { id: "newStore", input: DEMO_STORES.unknown },
  { id: "aNumber", input: DEMO_NUMBERS.anyTunisian },
];

export const STORE_EXAMPLES: readonly ExampleDef[] = [
  { id: "buyerNumber", input: DEMO_NUMBERS.buyerWithRefusals, seedReported: true },
];

export function examplesFor(mode: ScanMode): readonly ExampleDef[] {
  return mode === "store" ? STORE_EXAMPLES : BUYER_EXAMPLES;
}

export const SCAN_STEPS: readonly ScanStepId[] = ["platform", "identity", "ai", "ready"];

export interface TierDef {
  code: Tier;
  chipClassName: string;
  stripClassName: string;
  icon: IconName;
  countOf: "reviewed" | "underReview" | "underFinalReview";
}

interface ConsoleTier extends Pick<TierDef, "stripClassName" | "icon" | "countOf"> {
  chipExtraClassName?: string;
}

const NEUTRAL_STRIP = "border-line2 bg-input";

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

export function tierDef(code: Tier): TierDef {
  const def = TIER_BY_CODE.get(code);
  if (!def) throw new Error(`Unknown tier: ${code}`);
  return def;
}

export type TileId = "replies" | "orders" | "nameChanges" | "photos";

export interface TileValue {
  count: number;
  suffix?: string;
  ratio: number;
}

export interface TileDef {
  id: TileId;
  icon: IconName;
  barClassName: string;
  read: (view: ReportView) => TileValue;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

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

export type ReportTabId = "facts" | "replies" | "history";
export const REPORT_TABS: readonly ReportTabId[] = ["facts", "replies", "history"];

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

export function humanizeCode(code: string): string {
  return code.replace(/[_-]+/g, " ").trim();
}

export type StoreGateRowId = "refusedUnanswered" | "refusedSettled" | "delivered";
export type StoreGateResultId = "unanswered" | "settledReplied" | "confirmed";

export interface StoreGateRow {
  id: StoreGateRowId;
  month: string;
  result: StoreGateResultId;
}

export const STORE_GATE_DEMO = {
  reports: 2,
  delivered: 3,
  rows: [
    { id: "refusedUnanswered", month: "2026-09", result: "unanswered" },
    { id: "refusedSettled", month: "2026-07", result: "settledReplied" },
    { id: "delivered", month: "2026-05", result: "confirmed" },
  ] as readonly StoreGateRow[],
} as const;
