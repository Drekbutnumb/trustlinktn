export const PARTS = ["reports", "products"] as const;
export type Part = (typeof PARTS)[number];

export const REPORT_STATUSES = ["open", "actioned", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const TARGETS = ["product", "pcomment"] as const;
export type Target = (typeof TARGETS)[number];

export const TARGET_FILTERS = ["all", ...TARGETS] as const;
export type TargetFilter = (typeof TARGET_FILTERS)[number];

export const REPORTS_PAGE = 50;
export const REVIEW_LIMIT = 100;
export const THREAD_LIMIT = 50;
export const SUMMARY_LIMIT = 100;

export const POLL_MS = 60_000;

function oneOf<T extends string>(list: readonly T[], value: string | null | undefined): T | null {
  return value && (list as readonly string[]).includes(value) ? (value as T) : null;
}

export const partOf = (v: string | null | undefined): Part => oneOf(PARTS, v) ?? "reports";
export const statusOf = (v: string | null | undefined): ReportStatus =>
  oneOf(REPORT_STATUSES, v) ?? "open";
export const filterOf = (v: string | null | undefined): TargetFilter =>
  oneOf(TARGET_FILTERS, v) ?? "all";
export const targetOf = (v: string | null | undefined): Target | null => oneOf(TARGETS, v);

export const AGE_HOURS = { warn: 24, red: 72 } as const;
export type AgeTone = "calm" | "warn" | "red";

export const AGE_TONE_CLASS: Record<AgeTone, string> = {
  calm: "text-muted",
  warn: "text-warn-text",
  red: "text-red-text",
};

export function ageHours(from: string | null | undefined, now: number): number | null {
  if (!from) return null;
  const at = Date.parse(from);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, (now - at) / 3_600_000);
}

export function ageTone(hours: number | null): AgeTone {
  if (hours === null) return "calm";
  if (hours >= AGE_HOURS.red) return "red";
  if (hours >= AGE_HOURS.warn) return "warn";
  return "calm";
}

export const KIND_COLOR: Record<Target | "review", string> = {
  product: "var(--step-blue)",
  pcomment: "var(--step-amber)",
  review: "var(--step-mint)",
};

export type ChipTone = "neutral" | "strong" | "green" | "warn" | "accent" | "faint";

export const COMMENT_STATUSES = ["visible", "hidden", "removed"] as const;
export const SHOWN_COMMENT_STATUSES = ["author_deleted"] as const;

export function shownStatus(item: { status: string; removed_by?: string | null }): string {
  return item.status === "removed" && item.removed_by === "author" ? "author_deleted" : item.status;
}

export const STATUS_NOTES = ["hidden", "removed", "author_deleted", "taken_over"] as const;
export type StatusNote = (typeof STATUS_NOTES)[number];

export function statusNoteOf(item: {
  status: string;
  removed_by?: string | null;
  author_deleted?: boolean;
}): StatusNote | null {
  if (item.status === "visible") return null;
  if (item.status === "hidden") return "hidden";
  if (item.removed_by === "author") return "author_deleted";
  return item.author_deleted ? "taken_over" : "removed";
}
export const PRODUCT_STATUSES = [
  "draft",
  "review",
  "scheduled",
  "published",
  "paused",
  "refused",
  "removed",
] as const;
export const REPORT_ROW_STATUSES = REPORT_STATUSES;
export const ACCOUNT_STATUSES = ["active", "suspended", "deleted"] as const;
export const QUIET_STATUSES = ["visible", "published"] as const;

export const REPORT_SOURCES = ["user", "ai"] as const;
export const REPORT_REASONS = [
  "accusation",
  "offensive",
  "personal_info",
  "scam_ad",
  "spam",
  "other",
] as const;

export const STATUS_TONE: Record<string, ChipTone> = {
  visible: "green",
  published: "green",
  active: "green",
  open: "warn",
  hidden: "warn",
  review: "warn",
  suspended: "warn",
  scheduled: "strong",
  paused: "neutral",
  draft: "neutral",
  actioned: "strong",
  dismissed: "neutral",
  refused: "accent",
  removed: "accent",
  author_deleted: "faint",
  deleted: "faint",
};

export function toneOf(status: string): ChipTone {
  return STATUS_TONE[status] ?? "neutral";
}

export * from "./decisions";

export const ERROR_CODES = [
  "own_content",
  "not_visible",
  "not_restorable",
  "no_open_reports",
  "use_product_removal",
  "reason_required",
  "invalid_action",
  "invalid_target",
  "product_state_invalid",
  "product_not_found",
  "store_not_found",
] as const;

export function isKnownError(code: string): code is (typeof ERROR_CODES)[number] {
  return (ERROR_CODES as readonly string[]).includes(code);
}

export const STORE_STATES = ["open", "paused", "in_preparation", "closed"] as const;
export type StoreState = (typeof STORE_STATES)[number] | "other";

export function storeState(s: string): StoreState {
  return (STORE_STATES as readonly string[]).includes(s) ? (s as StoreState) : "other";
}

export const PLATFORM_NAMES: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  tayara: "Tayara",
  trustlinktn: "TrustLinkTN",
};

export function platformName(code: string): string {
  return PLATFORM_NAMES[code] ?? code;
}

export function initials(name: string): string {
  return (
    name
      .replace(/^@/, "")
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "·"
  );
}

export function caseKey(target: string, id: string): string {
  return `${target}:${id}`;
}

export { shortId } from "@/lib/ids";

function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function matches(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return fields.some((f) => !!f && fold(f).includes(q));
}

export function countBy<T>(items: readonly T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
}

export function shares(reasons: readonly { count: number }[]): number[] {
  const total = reasons.reduce((n, r) => n + r.count, 0);
  return reasons.map((r) => (total ? r.count / total : 0));
}
