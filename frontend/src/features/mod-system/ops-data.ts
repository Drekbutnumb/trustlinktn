import type { IconName } from "@/components/ui";

import { WORD_LISTS, type ListId } from "./lists-data";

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

export const JOB_LIMIT = 200;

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
  warn: "text-muted",
  red: "text-red-text",
};

export function sortJobs<T extends { created_at: string }>(
  jobs: readonly T[],
  state: JobState,
): T[] {
  const order = JOB_STATES.find((s) => s.id === state)?.order ?? "newest";
  const sorted = [...jobs].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return order === "oldest" ? sorted : sorted.reverse();
}

export function jobStatus(job: {
  dispatched_at: string | null;
  last_error: string | null;
}): "failing" | "waiting" | "sent" {
  if (job.last_error) return "failing";
  return job.dispatched_at ? "sent" : "waiting";
}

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

export function jobTypeCounts(
  jobs: readonly { job_type: string }[],
): { type: string; n: number }[] {
  const m = new Map<string, number>();
  for (const j of jobs) m.set(j.job_type, (m.get(j.job_type) ?? 0) + 1);
  return [...m.entries()]
    .map(([type, n]) => ({ type, n }))
    .sort((a, b) => b.n - a.n || a.type.localeCompare(b.type));
}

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

export const AUDIT_PAGE = 50;

export function auditCursor(
  items: readonly { created_at: string }[],
  limit: number,
): string | null {
  return items.length < limit ? null : (items[items.length - 1]?.created_at ?? null);
}

export type AuditTargetLink =
  { section: LinkTarget } | { part: "settings" | "lists" | "carriers" | "jobs"; list?: ListId };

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
