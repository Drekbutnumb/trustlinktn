// SYNCED FROM frontend/src/features/delivery/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The delivery companies page's small rules, kept apart from the components so they are tested
 * alone (facts only: nothing here grades a company).
 */
import { asTier, type Tier } from "@/lib/api";
import { tierLook } from "@/lib/tiers";

import type { Company, CompanyClaims } from "./api";
import { DISPUTE_STATES, DISPUTE_STATUSES, type DisputeState, type DisputeStatus } from "./data";

/** A company code as the address may carry it (`?company=`): trimmed, or null when empty. */
export function companyParam(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toLowerCase();
  return /^[a-z0-9_-]{2,32}$/.test(code) ? code : null;
}

/** The companies by name (the API gives them in its own order), never by a score. */
export function byName(companies: readonly Company[], locale: string): Company[] {
  return [...companies].sort((a, b) => a.name.localeCompare(b.name, locale));
}

/** The counts a company's claims show: under review, final review, reviewed by a moderator. */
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

/**
 * The colour of the 6 px dot in front of the claims' facts (the store dashboard's pill): the
 * tier's colour token; the theme-aware green only once settled; the muted grey while nothing is
 * reviewed yet; no dot when nothing is on record. A dot, never a filled chip: the words beside it
 * say the fact (counts), the tier only tints the dot.
 */
export function dotOf(tier: Tier): string | null {
  if (tier === "no_reports") return null;
  if (tier === "resolved") return "var(--green)";
  if (tier === "under_review" || tier === "under_final_review") return "var(--faint)";
  return `var(${tierLook(tier).color})`;
}

/** The tier of the claims (the evidence state), `no_reports` for a code this build does not know. */
export function tierOf(claims: CompanyClaims): Tier {
  return asTier(claims.tier);
}

/** `{type: count}` as rows, the largest first (ties by code), zeros left out. */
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
