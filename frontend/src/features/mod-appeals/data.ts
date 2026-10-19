import type { IconName } from "@/components/ui";
import type { AgeThresholds } from "@/features/mod-stores";

import type { Appeal } from "./api";

const DAY_MS = 86_400_000;

export const TARGET_TYPES = ["claim_outcome", "ownership_rejection", "sanction"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

export function targetOf(a: Pick<Appeal, "target_type">): TargetType | null {
  return (TARGET_TYPES as readonly string[]).includes(a.target_type)
    ? (a.target_type as TargetType)
    : null;
}

export const TARGET_LOOK: Record<TargetType, { icon: IconName; edge: string }> = {
  claim_outcome: { icon: "claims", edge: "var(--step-blue)" },
  ownership_rejection: { icon: "storefront", edge: "var(--step-amber)" },
  sanction: { icon: "shield", edge: "var(--red-text)" },
};

export const AGE: AgeThresholds = { warn: 3 * DAY_MS, late: 7 * DAY_MS };

export const APPEAL_FILTERS = [
  { id: "all", test: () => true },
  { id: "claim_outcome", test: (a) => a.target_type === "claim_outcome" },
  { id: "ownership_rejection", test: (a) => a.target_type === "ownership_rejection" },
  { id: "sanction", test: (a) => a.target_type === "sanction" },
  { id: "changed", test: (a) => !a.decision_current },
] as const satisfies readonly { id: string; test: (a: Appeal, now: number) => boolean }[];
export type AppealFilter = (typeof APPEAL_FILTERS)[number]["id"];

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

export const REASON_LIMITS = { min: 10, max: 2000 } as const;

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

export function readyReasons(decision: Decision, type: TargetType | null, current: boolean) {
  return READY_REASONS.filter(
    (r) =>
      r.decision === decision &&
      (r.kinds === "all" || (type !== null && r.kinds.includes(type))) &&
      (!r.onlyChanged || !current),
  ).map((r) => r.id);
}

export function canOverturn(a: Pick<Appeal, "decision_current" | "status">): boolean {
  return a.decision_current && a.status === "open";
}

export const SHORTCUTS: readonly { keys: readonly string[]; id: string }[] = [
  { keys: ["J", "K"], id: "move" },
  { keys: ["↵"], id: "open" },
  { keys: ["U"], id: "uphold" },
  { keys: ["O"], id: "overturn" },
];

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

export const ERROR_CODES = [
  "appeal_closed",
  "appeal_moot",
  "newer_claim_open",
  "admin_only",
  "conflict_of_interest",
] as const;

export function known<T extends string>(list: readonly T[], code: unknown): T | null {
  return typeof code === "string" && (list as readonly string[]).includes(code)
    ? (code as T)
    : null;
}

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
