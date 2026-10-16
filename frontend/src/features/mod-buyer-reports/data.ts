/**
 * "Modération › Rapports acheteurs" as data: the parts of the page, the flag states, the decisions
 * with their keys and ready reasons, the codes the API sends, and the small pure rules the page
 * shows (a code as typed -> as stored, checks against orders). Adding one is adding one item (and
 * its words in messages/mod-buyer-reports.json).
 */
import type { IconName } from "@/components/ui";
import type { AgeThresholds } from "@/features/mod-stores";

import type { CheckNumbers, FlagStatus } from "./api";

const HOUR_MS = 3_600_000;

/* ---- the parts of the page (kept in ?part=) ---- */

export const PARTS = ["flags", "trace"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as Part) : "flags";
}

/** The states of a flag (a chip each; words: `statuses.<id>`). */
export const FLAG_STATUSES = [
  "open",
  "cleared",
  "revoked",
] as const satisfies readonly FlagStatus[];

export function statusOf(value: string | null | undefined): FlagStatus {
  return (FLAG_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as FlagStatus)
    : "open";
}

/** A status as a neutral outline with a dot (green only once decided). */
export const STATUS_DOT: Record<FlagStatus, string> = {
  open: "bg-warn-text",
  cleared: "bg-green",
  revoked: "bg-green",
};

/** A flag waits: amber after a day, red after three. */
export const AGE: AgeThresholds = { warn: 24 * HOUR_MS, late: 72 * HOUR_MS };

/* ---- decisions ---- */

export const DECISIONS = ["revoke", "clear", "restore"] as const;
export type Decision = (typeof DECISIONS)[number];

/** The decisions of an open flag and their keys (red only for the main one). */
export const FLAG_DECISIONS = [
  { id: "revoke", key: "V", tone: "primary", icon: "lock" },
  { id: "clear", key: "L", tone: "neutral", icon: "check" },
] as const satisfies readonly {
  id: Decision;
  key: string;
  tone: "primary" | "neutral";
  icon: IconName;
}[];

/** The API's limits for a written reason. */
export const REASON_LIMITS = { min: 5, max: 1000 } as const;

/** Ready reasons (words: `reasons.<decision>.<id>`, with {store}, {checks}, {orders}, {code}). */
export const READY_REASONS: Record<Decision, readonly string[]> = {
  revoke: ["leaked", "checksNoOrders", "sameNumberAgain"],
  clear: ["groupOrders", "newStore", "explained"],
  restore: ["otherPhone", "explained"],
};

/** The keys of the flags queue (words: `keys.<id>`). */
export const SHORTCUTS = [
  { keys: ["J", "K"], id: "move" },
  { keys: ["↵"], id: "open" },
  { keys: ["V"], id: "revoke" },
  { keys: ["L"], id: "clear" },
] as const;

/** Error codes this page has its own words for (`errors.<code>`); the app's `errors.codes` first. */
export const ERROR_CODES = [
  "already_revoked",
  "not_revoked",
  "flag_decided",
  "reason_required",
  "admin_only",
  "self_sanction",
] as const;

export function known<T extends string>(
  list: readonly T[],
  code: string | null | undefined,
): T | null {
  return code && (list as readonly string[]).includes(code) ? (code as T) : null;
}

/* ---- the rules the page shows ---- */

/** A code as typed (spaces, dashes, a leading #, lower case) -> as printed and stored. */
export function cleanCode(raw: string): string {
  return raw.replace(/[\s\-#·.]/g, "").toUpperCase();
}

/** A code worth asking for: 4 to 16 letters and digits once cleaned. */
export function codeOk(raw: string): boolean {
  return /^[0-9A-Z]{4,16}$/.test(cleanCode(raw));
}

/** Checks per order over the window (at least one order counted, as the scan does). */
export function ratioOf(n: Pick<CheckNumbers, "checks" | "orders">): number {
  return Math.round((n.checks / Math.max(n.orders, 1)) * 10) / 10;
}

/** The scan's rule: at least `min_checks` checks and more than `ratio` times the orders. */
export function overThreshold(
  n: Pick<CheckNumbers, "checks" | "orders">,
  t: { min_checks: number; ratio: number },
): boolean {
  return n.checks >= t.min_checks && n.checks > t.ratio * Math.max(n.orders, 1);
}
