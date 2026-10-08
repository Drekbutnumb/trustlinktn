/**
 * Background jobs and the audit log as data (re-exported by data.ts): the job filters with the
 * counter that counts each, the age thresholds, the ids of a payload that open a page, the ready
 * action filters of the log, where a target opens, the icon of an action.
 */
import type { IconName } from "@/components/ui";

import { WORD_LISTS, type ListId } from "./lists-data";

/** Where a link inside the page goes: a moderator section or a public page. */
export type LinkTarget =
  | "claims"
  | "evidence"
  | "users"
  | "tickets"
  | "appeals"
  | "stores"
  | "product"
  | "post"
  | "dispute";

/* ---- jobs ---- */

/** The job filters (API `state`), each with the counter of `GET /admin/stats` that counts it. */
export const JOB_STATES = [
  { id: "failing", stat: "jobs_failing", order: "oldest" },
  { id: "waiting", stat: "jobs_waiting", order: "oldest" },
  { id: "parked", stat: "jobs_parked", order: "oldest" },
  { id: "all", stat: null, order: "newest" },
] as const;
export type JobState = (typeof JOB_STATES)[number]["id"];

export function jobStateOf(value: string | null | undefined): JobState {
  return JOB_STATES.some((s) => s.id === value) ? (value as JobState) : "failing";
}

/** How many jobs one list asks for (the API's maximum). */
export const JOB_LIMIT = 200;

/** A job turns amber, then red, after this many minutes without reaching the worker. */
export const AGE_THRESHOLDS = {
  jobs: { warnMinutes: 10, redMinutes: 60 },
} as const;

export type AgeTone = "ok" | "warn" | "red";

export function ageTone(
  createdAt: string,
  now: number,
  t: { warnMinutes: number; redMinutes: number },
): AgeTone {
  const minutes = (now - new Date(createdAt).getTime()) / 60_000;
  if (minutes >= t.redMinutes) return "red";
  if (minutes >= t.warnMinutes) return "warn";
  return "ok";
}

export const AGE_CLASS: Record<AgeTone, string> = {
  ok: "text-muted",
  warn: "text-warn-text",
  red: "text-red-text",
};

/** Oldest first where something waits; newest first for "all". */
export function sortJobs<T extends { created_at: string }>(
  jobs: readonly T[],
  state: JobState,
): T[] {
  const order = JOB_STATES.find((s) => s.id === state)?.order ?? "newest";
  const sorted = [...jobs].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return order === "oldest" ? sorted : sorted.reverse();
}

/** A job's state from its own fields (the chip of a row in "all"). */
export function jobStatus(job: {
  dispatched_at: string | null;
  last_error: string | null;
}): "failing" | "waiting" | "sent" {
  if (job.last_error) return "failing";
  return job.dispatched_at ? "sent" : "waiting";
}

/** Ids inside a job's payload that open a page (field -> where). */
export const PAYLOAD_LINKS: readonly { field: string; to: LinkTarget }[] = [
  { field: "claim_id", to: "claims" },
  { field: "evidence_id", to: "evidence" },
  { field: "user_id", to: "users" },
  { field: "reporter_id", to: "users" },
  { field: "ticket_id", to: "tickets" },
  { field: "appeal_id", to: "appeals" },
  { field: "product_id", to: "product" },
  { field: "post_id", to: "post" },
];

export function payloadLinks(
  payload: Record<string, unknown> | null | undefined,
): { field: string; id: string; to: LinkTarget }[] {
  if (!payload) return [];
  return PAYLOAD_LINKS.flatMap(({ field, to }) => {
    const v = payload[field];
    return typeof v === "string" && v ? [{ field, id: v, to }] : [];
  });
}

/** The job types of a list with how many of each (the type chips, most first). */
export function jobTypeCounts(
  jobs: readonly { job_type: string }[],
): { type: string; n: number }[] {
  const m = new Map<string, number>();
  for (const j of jobs) m.set(j.job_type, (m.get(j.job_type) ?? 0) + 1);
  return [...m.entries()]
    .map(([type, n]) => ({ type, n }))
    .sort((a, b) => b.n - a.n || a.type.localeCompare(b.type));
}

/* ---- audit log ---- */

/** Ready action filters (the API's `action` is a prefix); a typed prefix works too. */
export const AUDIT_PREFIXES = [
  "claim.",
  "setting.",
  "claim_type.",
  "claim_outcome.",
  "evidence_kind.",
  "lookup.",
  "carrier.",
  "job.",
  "user.",
  "account.",
  "sanction.",
  "store.",
  "ownership.",
  "ticket.",
  "product.",
  "community.",
  "review_photo.",
  "ai_model.",
  "whatsapp.",
] as const;

/** Rows of one page of the log. */
export const AUDIT_PAGE = 50;

/** The next page starts before the last row's time (keyset); `null` = the end. */
export function auditCursor(
  items: readonly { created_at: string }[],
  limit: number,
): string | null {
  return items.length < limit ? null : (items[items.length - 1]?.created_at ?? null);
}

export type AuditTargetLink =
  { section: LinkTarget } | { part: "settings" | "lists" | "carriers" | "jobs"; list?: ListId };

/**
 * Where a row's target opens: another moderator section, a public page, or a part of this one. A
 * word of the other lists is logged with its list as the target type (`lookup.update`).
 */
export const AUDIT_TARGETS: Readonly<Record<string, AuditTargetLink>> = {
  ...Object.fromEntries(WORD_LISTS.map((list) => [list, { part: "lists", list } as const])),
  user: { section: "users" },
  claim: { section: "claims" },
  evidence: { section: "evidence" },
  ticket: { section: "tickets" },
  product: { section: "product" },
  post: { section: "post" },
  setting: { part: "settings" },
  claim_type: { part: "lists", list: "claim_types" },
  claim_outcome: { part: "lists", list: "outcomes" },
  evidence_kind: { part: "lists", list: "evidence_kinds" },
  carrier: { part: "carriers" },
  outbox: { part: "jobs" },
};

/** The icon of an action, by its family (the words before the first dot). */
export const ACTION_ICONS: Readonly<Record<string, IconName>> = {
  claim: "claims",
  setting: "sliders",
  claim_type: "list",
  claim_outcome: "list",
  evidence_kind: "image",
  lookup: "list",
  evidence: "image",
  carrier: "truck",
  job: "cycle",
  user: "user",
  account: "user",
  sanction: "scale",
  store: "storefront",
  business_phone: "phone",
  ownership: "shieldCheck",
  ticket: "flag",
  message: "chat",
  product: "tag",
  community: "bubbles",
  post: "bubbles",
  comment: "bubbles",
  rating: "star",
  review_photo: "star",
  ai_model: "sparkles",
  ai: "sparkles",
  watcher: "sparkles",
  whatsapp: "whatsapp",
  notify: "bell",
  score: "scale",
  image: "picture",
};

export function actionIcon(action: string): IconName {
  return ACTION_ICONS[action.split(".")[0] ?? ""] ?? "clipboard";
}
