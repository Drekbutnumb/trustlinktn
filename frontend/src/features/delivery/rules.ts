import { asTier, type Tier } from "@/lib/api";
import { tierLook } from "@/lib/tiers";

import type { Company, CompanyClaims } from "./api";
import { DISPUTE_STATES, DISPUTE_STATUSES, type DisputeState, type DisputeStatus } from "./data";

export function companyParam(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toLowerCase();
  return /^[a-z0-9_-]{2,32}$/.test(code) ? code : null;
}

export function byName(companies: readonly Company[], locale: string): Company[] {
  return [...companies].sort((a, b) => a.name.localeCompare(b.name, locale));
}

export function claimCounts(claims: CompanyClaims): {
  review: number;
  final: number;
  reviewed: number;
  total: number;
} {
  const review = claims.under_review;
  const final = claims.under_final_review ?? 0;
  const reviewed = claims.reviewed_total;
  return { review, final, reviewed, total: review + final + reviewed };
}

export function dotOf(tier: Tier): string | null {
  if (tier === "no_reports") return null;
  if (tier === "resolved") return "var(--green)";
  if (tier === "under_review" || tier === "under_final_review") return "var(--faint)";
  return `var(${tierLook(tier).color})`;
}

export function tierOf(claims: CompanyClaims): Tier {
  return asTier(claims.tier);
}

export function countRows(counts: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(counts ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function stateOf(value: string): DisputeState | null {
  return (DISPUTE_STATES as readonly string[]).includes(value) ? (value as DisputeState) : null;
}

export function statusOf(value: string): DisputeStatus | null {
  return (DISPUTE_STATUSES as readonly string[]).includes(value) ? (value as DisputeStatus) : null;
}
