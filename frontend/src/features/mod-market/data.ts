/**
 * Marché moderation (moderator section "market"): reported products and comments under a product,
 * products of a sensitive category waiting for a first look. Every list of the page lives here
 * (parts, filters, thresholds, colours, states; the decisions, ready reasons and keys are in
 * decisions.ts, re-exported here), so adding one is adding one item. Words:
 * messages/mod-market.json (namespace `modMarket`), keyed by these codes. Pure functions only
 * (tested in __tests__/data.test.ts).
 */

/* ------------------------------------------------------------------ */
/* Parts, filters                                                      */
/* ------------------------------------------------------------------ */

/** The section's parts (segmented buttons of the job line, `?part=`). */
export const PARTS = ["reports", "products"] as const;
export type Part = (typeof PARTS)[number];

/** The report queue's states (`GET /moderation/market?status=`). */
export const REPORT_STATUSES = ["open", "actioned", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** What was reported: a product or a comment under a product (`target_type`). */
export const TARGETS = ["product", "pcomment"] as const;
export type Target = (typeof TARGETS)[number];

/** The type chips above the report list. */
export const TARGET_FILTERS = ["all", ...TARGETS] as const;
export type TargetFilter = (typeof TARGET_FILTERS)[number];

/** Page sizes the API accepts (both queues: 1..100; comments under a product: 1..50). */
export const REPORTS_PAGE = 50;
export const REVIEW_LIMIT = 100;
export const THREAD_LIMIT = 50;
/** The open reports asked once for the counts (the API's largest page). */
export const SUMMARY_LIMIT = 100;

/** How often an open page asks the queues again (paused while the tab is hidden). */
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

/* ------------------------------------------------------------------ */
/* Age                                                                  */
/* ------------------------------------------------------------------ */

/** Hours a case may wait before its age turns amber, then red. */
export const AGE_HOURS = { warn: 24, red: 72 } as const;
export type AgeTone = "calm" | "warn" | "red";

export const AGE_TONE_CLASS: Record<AgeTone, string> = {
  calm: "text-muted",
  warn: "text-warn-text",
  red: "text-red-text",
};

/** Hours since `from` (null when unknown). */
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

/* ------------------------------------------------------------------ */
/* Looks                                                                */
/* ------------------------------------------------------------------ */

/** The coloured edge of a row: a product in blue, a comment in amber, a product to check in mint. */
export const KIND_COLOR: Record<Target | "review", string> = {
  product: "var(--step-blue)",
  pcomment: "var(--step-amber)",
  review: "var(--step-mint)",
};

export type ChipTone = "neutral" | "strong" | "green" | "warn" | "accent" | "faint";

/** A comment's states (`status` of a `pcomment`). */
export const COMMENT_STATUSES = ["visible", "hidden", "removed"] as const;
/**
 * A removed comment's state as the page says it: its author deleted it (`removed_by` "author"), a
 * fact of its own (never restored), next to "removed" (a moderator's removal).
 */
export const SHOWN_COMMENT_STATUSES = ["author_deleted"] as const;

/** The comment's state to show: "author_deleted" when its author deleted it, else `status`. */
export function shownStatus(item: { status: string; removed_by?: string | null }): string {
  return item.status === "removed" && item.removed_by === "author" ? "author_deleted" : item.status;
}

/** The line under a comment that readers no longer see (`case.statusNote.<note>`). */
export const STATUS_NOTES = ["hidden", "removed", "author_deleted", "taken_over"] as const;
export type StatusNote = (typeof STATUS_NOTES)[number];

/**
 * Why readers no longer see a comment: hidden, removed by a moderator, deleted by its author, or
 * deleted by its author then removed by a moderator (`author_deleted` stays true). Null: visible.
 */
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
/** A product's states (catalogue reference `statuses`). */
export const PRODUCT_STATUSES = [
  "draft",
  "review",
  "scheduled",
  "published",
  "paused",
  "refused",
  "removed",
] as const;
/** A report's states. */
export const REPORT_ROW_STATUSES = REPORT_STATUSES;
/** An account's states (the author's facts). */
export const ACCOUNT_STATUSES = ["active", "suspended", "deleted"] as const;
/** The usual states a row doesn't need to say. */
export const QUIET_STATUSES = ["visible", "published"] as const;

/** Where a report came from: a member, or the automatic check (information, never a decision). */
export const REPORT_SOURCES = ["user", "ai"] as const;
/** The reasons of `GET /content-reports/reasons` this page words (a code not listed shows the
 * database's word in the page's locale, `@/lib/lookups`, else the API's label). */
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

/* ------------------------------------------------------------------ */
/* Errors, platforms                                                    */
/* ------------------------------------------------------------------ */

/** Error codes of these endpoints with their own words (`errors.<code>`); any other code uses the
 * app's `errors.codes`, else a generic line. */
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

/** A store's states on its public page (another reads as "other"). */
export const STORE_STATES = ["open", "paused", "in_preparation", "closed"] as const;
export type StoreState = (typeof STORE_STATES)[number] | "other";

export function storeState(s: string): StoreState {
  return (STORE_STATES as readonly string[]).includes(s) ? (s as StoreState) : "other";
}

/** Platform names as their owners write them (a code not listed shows itself). */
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

/* ------------------------------------------------------------------ */
/* Small helpers                                                        */
/* ------------------------------------------------------------------ */

/** "Dar Rayhana" → "DR", "@sana.team" → "ST". */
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

/** One key for a report case (`pcomment:<id>`), the same in the list and the URL. */
export function caseKey(target: string, id: string): string {
  return `${target}:${id}`;
}

/** The short form of an id (one rule for every staff page). */
export { shortId } from "@/lib/ids";

function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Whether any of `fields` holds `query` (accents and case ignored; empty query = yes). */
export function matches(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return fields.some((f) => !!f && fold(f).includes(q));
}

/** Counts by a key ("product" → 3). */
export function countBy<T>(items: readonly T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
}

/** The reasons' share of the reports, for the bars (0..1, the largest first as the API sends). */
export function shares(reasons: readonly { count: number }[]): number[] {
  const total = reasons.reduce((n, r) => n + r.count, 0);
  return reasons.map((r) => (total ? r.count / total : 0));
}
