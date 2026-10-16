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
  /** Messages key under `delivery.stats`. */
  key: "orders" | "delivered" | "refused" | "returned" | "deliveredRate" | "avgDays";
  format: StatFormat;
  value: (stats: CompanyStats) => number | null;
}

/** The delivery facts of a company, in reading order (orders confirmed by the buyers). */
export const STAT_CELLS: readonly StatCell[] = [
  { key: "orders", format: "count", value: (s) => s.orders },
  { key: "delivered", format: "count", value: (s) => s.delivered },
  { key: "refused", format: "count", value: (s) => s.refused },
  { key: "returned", format: "count", value: (s) => s.returned },
  { key: "deliveredRate", format: "percent", value: (s) => s.delivered_rate },
  { key: "avgDays", format: "days", value: (s) => s.avg_days_to_deliver },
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
