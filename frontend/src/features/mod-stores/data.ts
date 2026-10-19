/**
 * "Modération › Boutiques" as data: the parts of the page, the filters, the decisions and their
 * keys, the ready reasons, the age thresholds, the result codes the API sends. Adding one is adding
 * one item (and its words in messages/mod-stores.json).
 */
import type { IconName } from "@/components/ui";

import type { OwnershipItem, Score, ScoreSide } from "./api";
import { DAY_MS, HOUR_MS, type AgeThresholds } from "./kit/logic";

/* ---- the parts of the page (segmented buttons on the job line, kept in ?part=) ---- */

export const PARTS = ["ownership", "tiers", "snapshots"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as Part) : "ownership";
}

/* ---- ages: amber, then red, after these waits ---- */

export const AGE: Record<"ownership" | "tiers", AgeThresholds> = {
  ownership: { warn: 12 * HOUR_MS, late: 36 * HOUR_MS },
  tiers: { warn: 2 * DAY_MS, late: 5 * DAY_MS },
};

/** A verification that expires sooner than this is flagged ("expire bientôt"). */
export const EXPIRING_MS = 12 * HOUR_MS;

/* ---- filters (a chip each, with its count) ---- */

type Filter<T> = { id: string; test: (item: T, now: number) => boolean };

export const OWNERSHIP_FILTERS = [
  { id: "all", test: () => true },
  // the automation already opened the page (its check result or a snapshot is there)
  { id: "checked", test: (i) => i.last_check_result != null || i.snapshot_id != null },
  // another account owns the store now: approving is refused by the API
  { id: "ownedElsewhere", test: (i) => i.store_currently_verified && !i.verified_by_requester },
  { id: "expiring", test: (i, now) => Date.parse(i.expires_at) - now < EXPIRING_MS },
] as const satisfies readonly Filter<OwnershipItem>[];
export type OwnershipFilter = (typeof OWNERSHIP_FILTERS)[number]["id"];

export const TIER_FILTERS = [
  { id: "all", test: () => true },
  { id: "seller", test: (s) => s.side === "seller" },
  { id: "buyer", test: (s) => s.side === "buyer" },
  { id: "delivery", test: (s) => s.side === "delivery" },
] as const satisfies readonly Filter<Score>[];
export type TierFilter = (typeof TIER_FILTERS)[number]["id"];

/* ---- decisions, their keys and their ready reasons ---- */

export const OWNERSHIP_DECISIONS = [
  { id: "approve", key: "A", tone: "primary", icon: "check" },
  { id: "reject", key: "R", tone: "neutral", icon: "close" },
] as const satisfies readonly {
  id: "approve" | "reject";
  key: string;
  tone: "primary" | "neutral";
  icon: IconName;
}[];
export type OwnershipDecision = (typeof OWNERSHIP_DECISIONS)[number]["id"];

/** The API's limits for the written reason (OwnershipDecisionIn.reason). */
export const OWNERSHIP_REASON_LIMITS = { min: 5, max: 1000 } as const;

/** Ready reasons (words: `reasons.<decision>.<id>`, with {code}, {handle}, {platform}). */
export const OWNERSHIP_REASONS: Record<OwnershipDecision, readonly string[]> = {
  approve: ["codeVisible", "codeOnPage"],
  reject: ["codeMissing", "otherPage", "unreadable", "codeNotOnPage", "codeByVisitor"],
};

/** The key that confirms a top tier. */
export const CONFIRM_KEY = "C";

/** The keys of each part, shown with <Kbd> under the case (words: `keys.<id>`). */
export const SHORTCUTS: Record<
  "ownership" | "tiers",
  readonly { keys: readonly string[]; id: string }[]
> = {
  ownership: [
    { keys: ["J", "K"], id: "move" },
    { keys: ["↵"], id: "open" },
    { keys: ["A"], id: "approve" },
    { keys: ["R"], id: "reject" },
  ],
  tiers: [
    { keys: ["J", "K"], id: "move" },
    { keys: ["↵"], id: "open" },
    { keys: [CONFIRM_KEY], id: "confirm" },
  ],
};

/* ---- codes the API sends (words: platforms.*, checks.*, results.*, sides.*) ---- */

export const PLATFORMS = ["instagram", "facebook", "tiktok", "tayara", "website"] as const;

/** `last_check_result` of a verification (services/ownership.record_check). */
export const CHECK_RESULTS = [
  "code_found",
  "code_not_found",
  "code_in_page_body",
  "store_already_verified",
  "blocked",
  "not_found",
  "error",
  "other_account",
] as const;

export function isPageBody(item: Pick<OwnershipItem, "method" | "last_check_result">): boolean {
  return item.method === "bio_code" && item.last_check_result === "code_in_page_body";
}

/** `result` of a snapshot (services/browser.classify). */
export const SNAPSHOT_RESULTS = ["ok", "blocked", "not_found", "error", "other_account"] as const;

export const RESULT_TONE: Record<string, "green" | "warn" | "neutral"> = {
  ok: "green",
  code_found: "green",
  code_not_found: "warn",
  code_in_page_body: "warn",
  store_already_verified: "warn",
  other_account: "warn",
  blocked: "neutral",
  not_found: "warn",
  error: "neutral",
};

export const METHODS = ["screenshot", "bio_code", "email"] as const;

/** `target.type` of a staff case: what a score is about (words: `tiers.targetTypes.*`). */
export const TARGET_TYPES = ["profile", "store", "phone", "carrier", "delivery_agent"] as const;

/** Error codes this page has its own words for (`errors.<code>`); the app's `errors.codes` first. */
export const ERROR_CODES = [
  "challenge_closed",
  "store_already_verified",
  "nothing_to_confirm",
  "not_a_store",
  "invalid_identifier",
] as const;

/** The word of a code when the list knows it, else the code itself (a new code still shows). */
export function known<T extends string>(
  list: readonly T[],
  code: string | null | undefined,
): T | null {
  return code && (list as readonly string[]).includes(code) ? (code as T) : null;
}

export const SIDES = ["seller", "buyer", "delivery"] as const satisfies readonly ScoreSide[];

export function isSide(v: string): v is ScoreSide {
  return (SIDES as readonly string[]).includes(v);
}

/* ---- the score's breakdown (score v1, services/trust_score.py) ---- */

export interface Breakdown {
  score: number;
  candidate_tier: string | null;
  independent_groups: number;
  under_review: number;
  under_final_review: number;
  reviewed: number;
  claims: { claim_id: string; group: string; weight: number }[];
  params: {
    saturation: number;
    half_life_days: number;
    min_reporters: number;
    enter: number;
    stay: number;
  };
}

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** The breakdown the API keeps with a score, read safely (missing parts are 0). */
export function breakdownOf(s: Score): Breakdown {
  const b = (s.breakdown ?? {}) as Record<string, unknown>;
  const p = (b.params ?? {}) as Record<string, unknown>;
  const claims = Array.isArray(b.claims) ? (b.claims as Record<string, unknown>[]) : [];
  return {
    score: num(b.score, s.score),
    candidate_tier: typeof b.candidate_tier === "string" ? b.candidate_tier : null,
    independent_groups: num(b.independent_groups),
    under_review: num(b.under_review),
    under_final_review: num(b.under_final_review),
    reviewed: num(b.reviewed),
    claims: claims
      .filter((c) => typeof c.claim_id === "string")
      .map((c) => ({
        claim_id: c.claim_id as string,
        group: String(c.group ?? ""),
        weight: num(c.weight),
      }))
      .sort((a, b) => b.weight - a.weight),
    params: {
      saturation: num(p.saturation),
      half_life_days: num(p.half_life_days),
      min_reporters: num(p.min_reporters),
      enter: num(p.enter),
      stay: num(p.stay),
    },
  };
}

/** The counts of a breakdown shown as tiles (words: `tiers.counts.<id>`). */
export const BREAKDOWN_COUNTS = [
  "independent_groups",
  "reviewed",
  "under_review",
  "under_final_review",
] as const;

/** The settings the score used (words: `tiers.params.<id>`). */
export const PARAMS = ["min_reporters", "enter", "stay", "saturation", "half_life_days"] as const;

export interface TierRule {
  id: "reporters" | "score";
  value: number;
  need: number;
  met: boolean;
}

/**
 * The two facts that put a target in the top tier (score v1): enough independent reporters, and
 * a score at the threshold (the lower "stay" threshold when it already holds the tier).
 */
export function tierRules(s: Score): TierRule[] {
  const b = breakdownOf(s);
  const need = s.tier === "corroborated" ? b.params.stay : b.params.enter;
  return [
    {
      id: "reporters",
      value: b.independent_groups,
      need: b.params.min_reporters,
      met: b.independent_groups >= b.params.min_reporters,
    },
    { id: "score", value: s.score, need, met: s.score >= need },
  ];
}

/** A pending tier is waiting for this confirmation. */
export function canConfirm(s: Score): boolean {
  return s.proposed_tier === "corroborated";
}

/** "cluster:side": one score's id in the URL. */
export function scoreKey(s: Pick<Score, "cluster_id" | "side">): string {
  return `${s.cluster_id}:${s.side}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function looksLikeUuid(v: string): boolean {
  return UUID.test(v.trim());
}

/** A store link a moderator can paste (the API resolves it; this only catches empty input). */
export function looksLikeLink(v: string): boolean {
  const s = v.trim();
  return s.length >= 3 && s.length <= 2048 && /[.\/]/.test(s);
}
