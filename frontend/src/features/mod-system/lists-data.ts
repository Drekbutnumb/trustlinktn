/**
 * The lookup lists and the carriers as data (re-exported by data.ts): which lists exist, which can
 * grow, the claim type fields and their bounds (the API's, openapi ClaimTypeIn / OutcomeIn /
 * EvidenceKindIn / CarrierIn), what changed in a draft, and a carrier's representatives read from
 * the audit log.
 */
import { sameValue } from "./settings-data";

export const LISTS = ["claim_types", "outcomes", "evidence_kinds"] as const;
export type ListId = (typeof LISTS)[number];

export function listOf(value: string | null | undefined): ListId {
  return (LISTS as readonly string[]).includes(value ?? "") ? (value as ListId) : "claim_types";
}

/** Lists a row can be added to (claim outcomes come with the code: here their words, weights and
 * "active" change; a new outcome needs a migration). */
export const ADDABLE_LISTS: readonly ListId[] = ["claim_types", "evidence_kinds"];

export const DIRECTIONS = ["buyer_to_seller", "seller_to_buyer", "either", "to_delivery"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const REPORTER_ROLES = ["buyer", "store"] as const;
export type ReporterRole = (typeof REPORTER_ROLES)[number];

/** The facts an outcome carries, read-only here (the code decides them). */
export const OUTCOME_FACTS = ["category", "set_by", "applies_to"] as const;

/** A code the API accepts for a new type, kind or carrier. */
export const CODE_PATTERN = /^[a-z0-9_]{2,32}$/;

/** The bounds the API sets. */
export const LIMITS = {
  typeWeight: { min: 0, max: 5, step: 0.1 },
  windowDays: { min: 1, max: 90, step: 1 },
  outcomeWeight: { min: 0, max: 2, step: 0.1 },
  penalty: { min: 0, max: 1, step: 0.05 },
  typeDescription: 500,
  outcomeDescription: 200,
  kindDescription: 300,
  carrierName: 64,
  carrierWebsite: 300,
} as const;

export interface ClaimTypeDraft {
  description: string;
  direction: Direction;
  required_evidence: string[][];
  reporter_roles: ReporterRole[];
  weight: number;
  response_window_days: number;
  active: boolean;
}

export function emptyClaimType(): ClaimTypeDraft {
  return {
    description: "",
    direction: "buyer_to_seller",
    required_evidence: [[]],
    reporter_roles: [],
    weight: 1,
    response_window_days: 10,
    active: true,
  };
}

function inRange(n: number, r: { min: number; max: number }): boolean {
  return Number.isFinite(n) && n >= r.min && n <= r.max;
}

/** What still stops a claim type from being saved (word keys); empty = ready. */
export function claimTypeProblems(d: ClaimTypeDraft): string[] {
  const out: string[] = [];
  if (!d.description.trim()) out.push("description");
  if (d.required_evidence.length === 0 || d.required_evidence.every((g) => g.length === 0))
    out.push("evidence");
  if (!inRange(d.weight, LIMITS.typeWeight)) out.push("weight");
  if (
    !Number.isInteger(d.response_window_days) ||
    !inRange(d.response_window_days, LIMITS.windowDays)
  )
    out.push("window");
  return out;
}

/**
 * The body of `PUT /admin/claim-types/{code}`: every field for a new type, only what changed for
 * an existing one (the API keeps the rest). Empty evidence groups are dropped; roles [] = anyone.
 */
export function claimTypePatch(
  before: ClaimTypeDraft | null,
  draft: ClaimTypeDraft,
): Partial<ClaimTypeDraft> {
  const clean: ClaimTypeDraft = {
    ...draft,
    description: draft.description.trim(),
    required_evidence: draft.required_evidence.filter((g) => g.length > 0),
  };
  if (!before) return clean;
  return changedFields(before, clean);
}

/** Only the fields that changed ("send only the fields to change"). */
export function changedFields<T extends object>(before: T, draft: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(draft) as (keyof T)[]) {
    if (!sameValue(before[k], draft[k])) out[k] = draft[k];
  }
  return out;
}

/** For each evidence kind, the claim types that ask for it (the "asked by" line of a kind). */
export function kindsUsage(
  types: readonly { code: string; required_evidence: readonly (readonly string[])[] }[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of types)
    for (const code of new Set(t.required_evidence.flat())) (out[code] ??= []).push(t.code);
  return out;
}

/* ---- carriers ---- */

export interface AuditRowLike {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export const REP_ADD = "carrier.add_representative";
export const REP_REMOVE = "carrier.remove_representative";

export interface Representative {
  user_id: string;
  since: string;
  by: string | null;
}

/**
 * A carrier's representatives named or removed through the API, read from the audit log (newest
 * first): the last action on each account wins. Links made outside the API (the demo seed) are
 * not in the log, so they are not listed.
 */
export function representativesFromAudit(
  rows: readonly AuditRowLike[],
  carrier: string,
): Representative[] {
  const seen = new Set<string>();
  const out: Representative[] = [];
  for (const r of rows) {
    if (r.action !== REP_ADD && r.action !== REP_REMOVE) continue;
    if ((r.detail?.carrier as string | undefined) !== carrier) continue;
    if (seen.has(r.target_id)) continue;
    seen.add(r.target_id);
    if (r.action === REP_ADD)
      out.push({ user_id: r.target_id, since: r.created_at, by: r.actor_id });
  }
  return out;
}

/** An account id typed or pasted (a representative to remove who is not in the log). */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
