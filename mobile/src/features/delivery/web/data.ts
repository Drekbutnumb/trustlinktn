// SYNCED FROM frontend/src/features/delivery/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The delivery companies page's lists, as data (api map 3.2). Adding a cell, a state or a status
 * is one item here + its words in messages/delivery.json.
 */
import type { CompanyStats } from "./api";

/** How a stat cell is written: a whole count, a share (0..1), a number of days. */
export type StatFormat = "count" | "percent" | "days";

export interface StatCell {
  /** Messages key under `delivery.stats`: the tile's label. */
  key: "orders" | "delivered" | "refused" | "returned" | "deliveredRate" | "avgDays";
  format: StatFormat;
  value: (stats: CompanyStats) => number | null;
  /** Messages key under `delivery.stats` of the line under the value (what it is counted on). */
  sub?: "rateSub" | "avgSub" | "ordersSub" | "refusedSub" | "returnedSub";
  /** Shown on a company's card in the list too (the two rates). */
  inList?: boolean;
}

/**
 * The delivery facts of a company, in reading order: the two rates first, then the counts they
 * come from (orders the buyers confirmed). Six tiles, three per row: no half-empty row.
 */
export const STAT_CELLS: readonly StatCell[] = [
  {
    key: "deliveredRate",
    format: "percent",
    value: (s) => s.delivered_rate,
    sub: "rateSub",
    inList: true,
  },
  {
    key: "avgDays",
    format: "days",
    value: (s) => s.avg_days_to_deliver,
    sub: "avgSub",
    inList: true,
  },
  { key: "orders", format: "count", value: (s) => s.orders, sub: "ordersSub" },
  { key: "delivered", format: "count", value: (s) => s.delivered },
  { key: "refused", format: "count", value: (s) => s.refused, sub: "refusedSub" },
  { key: "returned", format: "count", value: (s) => s.returned, sub: "returnedSub" },
];

/** The public states of a dispute (they describe the evidence, hard rules). */
export const DISPUTE_STATES = ["unverified", "final_review", "verified"] as const;
export type DisputeState = (typeof DISPUTE_STATES)[number];

/** Where a dispute stands (`DisputeCardOut.status`), worded as facts. */
export const DISPUTE_STATUSES = [
  "awaiting_response",
  "disputed",
  "unanswered",
  "resolved_by_agreement",
  "closed_by_moderation",
] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

/** The query key of one company's view: `/delivery?company=<code>` (`deliveryCompanyHref`). */
export const COMPANY_PARAM = "company";
