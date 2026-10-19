import type { CompanyStats } from "./api";

export type StatFormat = "count" | "percent" | "days";

export interface StatCell {
  key: "orders" | "delivered" | "refused" | "returned" | "deliveredRate" | "avgDays";
  format: StatFormat;
  value: (stats: CompanyStats) => number | null;
  sub?: "rateSub" | "avgSub" | "ordersSub" | "refusedSub" | "returnedSub";
  inList?: boolean;
}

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

export const DISPUTE_STATES = ["unverified", "final_review", "verified"] as const;
export type DisputeState = (typeof DISPUTE_STATES)[number];

export const DISPUTE_STATUSES = [
  "awaiting_response",
  "disputed",
  "unanswered",
  "resolved_by_agreement",
  "closed_by_moderation",
] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const COMPANY_PARAM = "company";
