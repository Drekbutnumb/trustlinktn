/**
 * "Modération › Recours" as data: what can be appealed (and how it looks), the filters, the two
 * decisions and their keys, the ready reasons, the age thresholds, the codes the API sends. Adding
 * one is adding one item (and its words in messages/mod-appeals.json).
 */
import type { IconName } from "@/components/ui";
import type { AgeThresholds } from "@/features/mod-stores";

import type { Appeal } from "./api";

const DAY_MS = 86_400_000;

/* ---- what can be appealed ---- */

export const TARGET_TYPES = ["claim_outcome", "ownership_rejection", "sanction"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

export function targetOf(a: Pick<Appeal, "target_type">): TargetType | null {
  return (TARGET_TYPES as readonly string[]).includes(a.target_type)
    ? (a.target_type as TargetType)
    : null;
}

/** The icon and the start-edge colour (a token) of each kind of appeal. */
export const TARGET_LOOK: Record<TargetType, { icon: IconName; edge: string }> = {
  claim_outcome: { icon: "claims", edge: "var(--step-blue)" },
  ownership_rejection: { icon: "storefront", edge: "var(--step-amber)" },
  sanction: { icon: "shield", edge: "var(--red-text)" },
};

/* ---- ages ---- */

export const AGE: AgeThresholds = { warn: 3 * DAY_MS, late: 7 * DAY_MS };

/* ---- filters (a chip each, with its count) ---- */

export const APPEAL_FILTERS = [
  { id: "all", test: () => true },
  { id: "claim_outcome", test: (a) => a.target_type === "claim_outcome" },
  { id: "ownership_rejection", test: (a) => a.target_type === "ownership_rejection" },
  { id: "sanction", test: (a) => a.target_type === "sanction" },
  // the appealed decision changed since: the appeal can only be upheld (closed)
  { id: "changed", test: (a) => !a.decision_current },
] as const satisfies readonly { id: string; test: (a: Appeal, now: number) => boolean }[];
export type AppealFilter = (typeof APPEAL_FILTERS)[number]["id"];

/* ---- decisions ---- */

export const DECISIONS = [
  { id: "uphold", key: "U", tone: "neutral", icon: "shieldCheck" },
  { id: "overturn", key: "O", tone: "primary", icon: "cycle" },
] as const satisfies readonly {
  id: "uphold" | "overturn";
  key: string;
  tone: "primary" | "neutral";
  icon: IconName;
}[];
export type Decision = (typeof DECISIONS)[number]["id"];

/** The API's limits for the written reason (AppealDecisionIn.reason). */
export const REASON_LIMITS = { min: 10, max: 2000 } as const;

/**
 * Ready reasons (words: `reasons.<id>`): for which decision, which kinds of appeal ("all" = every
 * kind), and those that fit only a decision that changed since.
 */
export const READY_REASONS: readonly {
  id: string;
  decision: Decision;
  kinds: readonly TargetType[] | "all";
  onlyChanged?: boolean;
}[] = [
  { id: "changedSince", decision: "uphold", kinds: "all", onlyChanged: true },
  { id: "factsStand", decision: "uphold", kinds: "all" },
  { id: "nothingNew", decision: "uphold", kinds: ["claim_outcome"] },
  { id: "fileNew", decision: "uphold", kinds: ["claim_outcome"] },
  { id: "codeStillMissing", decision: "uphold", kinds: ["ownership_rejection"] },
  { id: "sanctionMatches", decision: "uphold", kinds: ["sanction"] },
  { id: "evidenceDiffers", decision: "overturn", kinds: ["claim_outcome"] },
  { id: "reasonUnclear", decision: "overturn", kinds: ["claim_outcome"] },
  { id: "codeVisible", decision: "overturn", kinds: ["ownership_rejection"] },
  { id: "sanctionNotMatching", decision: "overturn", kinds: ["sanction"] },
];

/** The ready reasons that fit this decision on this appeal. */
export function readyReasons(decision: Decision, type: TargetType | null, current: boolean) {
  return READY_REASONS.filter(
    (r) =>
      r.decision === decision &&
      (r.kinds === "all" || (type !== null && r.kinds.includes(type))) &&
      (!r.onlyChanged || !current),
  ).map((r) => r.id);
}

/** Overturning is refused by the API when the decision changed since (`409 appeal_moot`). */
export function canOverturn(a: Pick<Appeal, "decision_current" | "status">): boolean {
  return a.decision_current && a.status === "open";
}

/** The keys of the page, shown with <Kbd> (words: `keys.<id>`). */
export const SHORTCUTS: readonly { keys: readonly string[]; id: string }[] = [
  { keys: ["J", "K"], id: "move" },
  { keys: ["↵"], id: "open" },
  { keys: ["U"], id: "uphold" },
  { keys: ["O"], id: "overturn" },
];

/* ---- codes the API sends (words: directions.*, statuses.*, roles.*, sanctions.*) ---- */

export const DIRECTIONS = ["buyer_to_seller", "seller_to_buyer", "to_delivery"] as const;
export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
  "removed_by_moderation",
] as const;
export const APPELLANT_ROLES = ["claimant", "respondent"] as const;
export const ENTRY_ROLES = ["claimant", "respondent", "moderator"] as const;
export const SANCTION_KINDS = [
  "filing_suspended",
  "lookups_suspended",
  "account_suspended",
  "buyer_checks_revoked",
] as const;
export const SANCTION_SOURCES = ["staff", "strikes"] as const;
export const CHALLENGE_METHODS = ["screenshot", "bio_code", "email"] as const;

/** Error codes this page has its own words for (`errors.<code>`); the app's `errors.codes` first. */
export const ERROR_CODES = [
  "appeal_closed",
  "appeal_moot",
  "newer_claim_open",
  "admin_only",
  "conflict_of_interest",
] as const;

/** The word of a code when the list knows it, else null (the page then shows the code itself). */
export function known<T extends string>(list: readonly T[], code: unknown): T | null {
  return typeof code === "string" && (list as readonly string[]).includes(code)
    ? (code as T)
    : null;
}

/* ---- the appeal's context (free-form in the API: read safely) ---- */

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export interface ClaimContext {
  type: "claim_outcome";
  claimId: string | null;
  title: string | null;
  direction: string | null;
  status: string | null;
  outcome: string | null;
  reason: string | null;
  decidedAt: string | null;
  appellantRole: string | null;
}

export interface OwnershipContext {
  type: "ownership_rejection";
  challengeId: string | null;
  platform: string | null;
  handle: string | null;
  url: string | null;
  method: string | null;
  evidenceId: string | null;
  status: string | null;
  reason: string | null;
  decidedAt: string | null;
}

export interface SanctionContext {
  type: "sanction";
  sanctionId: string | null;
  userId: string | null;
  kind: string | null;
  source: string | null;
  reason: string | null;
  startsAt: string | null;
  endsAt: string | null;
  liftedAt: string | null;
}

export type Context = ClaimContext | OwnershipContext | SanctionContext;

/** What was decided, read from `context` (services/appeals._context). */
export function readContext(a: Pick<Appeal, "target_type" | "context">): Context | null {
  const c = (a.context ?? {}) as Record<string, unknown>;
  switch (a.target_type) {
    case "claim_outcome":
      return {
        type: "claim_outcome",
        claimId: str(c.claim_id),
        title: str(c.title),
        direction: str(c.direction),
        status: str(c.status),
        outcome: str(c.outcome_code),
        reason: str(c.outcome_reason),
        decidedAt: str(c.outcome_set_at),
        appellantRole: str(c.appellant_role),
      };
    case "ownership_rejection":
      return {
        type: "ownership_rejection",
        challengeId: str(c.challenge_id),
        platform: str(c.platform),
        handle: str(c.handle),
        url: str(c.url),
        method: str(c.method),
        evidenceId: str(c.evidence_id),
        status: str(c.status),
        reason: str(c.decision_reason),
        decidedAt: str(c.decided_at),
      };
    case "sanction":
      return {
        type: "sanction",
        sanctionId: str(c.sanction_id),
        userId: str(c.user_id),
        kind: str(c.kind),
        source: str(c.source),
        reason: str(c.reason),
        startsAt: str(c.starts_at),
        endsAt: str(c.ends_at),
        liftedAt: str(c.lifted_at),
      };
    default:
      return null;
  }
}

/** The texts a search looks in: the appeal's text and what it is about. */
export function searchable(a: Appeal): (string | null)[] {
  const c = readContext(a);
  const about =
    c?.type === "claim_outcome"
      ? [c.title, c.reason]
      : c?.type === "ownership_rejection"
        ? [c.handle, c.platform, c.reason]
        : c?.type === "sanction"
          ? [c.kind, c.reason]
          : [];
  return [a.text, a.id, ...about];
}
