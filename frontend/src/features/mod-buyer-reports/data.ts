import type { IconName } from "@/components/ui";
import type { AgeThresholds } from "@/features/mod-stores";

import type { CheckNumbers, FlagStatus } from "./api";

const HOUR_MS = 3_600_000;

export const PARTS = ["flags", "trace"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as Part) : "flags";
}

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

export const STATUS_DOT: Record<FlagStatus, string> = {
  open: "bg-warn-text",
  cleared: "bg-green",
  revoked: "bg-green",
};

export const AGE: AgeThresholds = { warn: 24 * HOUR_MS, late: 72 * HOUR_MS };

export const DECISIONS = ["revoke", "clear", "restore"] as const;
export type Decision = (typeof DECISIONS)[number];

export const FLAG_DECISIONS = [
  { id: "revoke", key: "V", tone: "primary", icon: "lock" },
  { id: "clear", key: "L", tone: "neutral", icon: "check" },
] as const satisfies readonly {
  id: Decision;
  key: string;
  tone: "primary" | "neutral";
  icon: IconName;
}[];

export const REASON_LIMITS = { min: 5, max: 1000 } as const;

export const READY_REASONS: Record<Decision, readonly string[]> = {
  revoke: ["leaked", "checksNoOrders", "sameNumberAgain"],
  clear: ["groupOrders", "newStore", "explained"],
  restore: ["otherPhone", "explained"],
};

export const SHORTCUTS = [
  { keys: ["J", "K"], id: "move" },
  { keys: ["↵"], id: "open" },
  { keys: ["V"], id: "revoke" },
  { keys: ["L"], id: "clear" },
] as const;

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

export function cleanCode(raw: string): string {
  return raw.replace(/[\s\-#·.]/g, "").toUpperCase();
}

export function codeOk(raw: string): boolean {
  return /^[0-9A-Z]{4,16}$/.test(cleanCode(raw));
}

export function ratioOf(n: Pick<CheckNumbers, "checks" | "orders">): number {
  return Math.round((n.checks / Math.max(n.orders, 1)) * 10) / 10;
}

export function overThreshold(
  n: Pick<CheckNumbers, "checks" | "orders">,
  t: { min_checks: number; ratio: number },
): boolean {
  return n.checks >= t.min_checks && n.checks > t.ratio * Math.max(n.orders, 1);
}
