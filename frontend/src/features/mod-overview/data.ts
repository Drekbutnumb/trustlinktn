/**
 * The moderator's home ("Vue d'ensemble"): every list of the page is an array here, so adding a
 * queue, a part, a shortcut, a number or a chart line is adding one item. Pure helpers (ages,
 * counts, chart geometry, the briefing's facts) are tested in __tests__/data.test.ts.
 */
import type { IconName } from "@/components/ui";
import { moderationHref } from "@/lib/routes";

/* ---------------------------------------------------------------- parts */

/** The parts of the page (the frame's segmented buttons, kept in `?part=`). */
export const PARTS = ["today", "mine", "numbers"] as const;
export type PartId = (typeof PARTS)[number];

export function parsePart(value: string | null | undefined): PartId {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as PartId) : "today";
}

/* ---------------------------------------------------------------- sections and links */

/** The sections a link can open (the frame's ids, without the overview itself). */
export type SectionId =
  | "claims"
  | "evidence"
  | "appeals"
  | "tickets"
  | "users"
  | "community"
  | "market"
  | "reviews"
  | "stores"
  | "ai"
  | "system";

/**
 * How a section opens one of its items: its own route (`/moderation/claims/<id>`) or the
 * section's list with the item open (`?id=<id>`). One line per section: change it here when a
 * section gets a detail route.
 */
export const DETAIL_ROUTE: Record<SectionId, "route" | "query"> = {
  claims: "route",
  evidence: "route",
  users: "route",
  appeals: "query",
  tickets: "route",
  community: "query",
  market: "query",
  reviews: "query",
  stores: "query",
  ai: "query",
  system: "query",
};

/** The list of a section, on one of its parts. */
export function sectionHref(section: SectionId, part?: string | null): string {
  const base = moderationHref(section);
  return part ? `${base}?part=${encodeURIComponent(part)}` : base;
}

/**
 * One item of a section (its route, or its list with the item open). `id` is the key the section
 * opens by (some sections key an item by kind and id, "post:<id>"); `extra` adds what the section
 * also needs to find it (the market's `t`).
 */
export function itemHref(
  section: SectionId,
  id: string,
  part?: string | null,
  extra?: Record<string, string>,
): string {
  if (DETAIL_ROUTE[section] === "route") return moderationHref(section, id);
  const q = new URLSearchParams();
  if (part) q.set("part", part);
  q.set("id", id);
  for (const [k, v] of Object.entries(extra ?? {})) q.set(k, v);
  return `${moderationHref(section)}?${q.toString()}`;
}

/** Where "the jobs and the evidence that fail" are handled. */
export const SYSTEM_JOBS_HREF = sectionHref("system", "jobs");

/* ---------------------------------------------------------------- queues */

/** Colour groups of the tiles: the frame's tab groups (decide, people, commerce, platform). */
export const GROUPS = ["red", "amber", "blue", "mint"] as const;
export type GroupId = (typeof GROUPS)[number];

/** The small counts a tile may show under its oldest item (each one is a message `facts.<key>`). */
export const FACT_KEYS = [
  "assignedOther",
  "labelWords",
  "reused",
  "unprocessed",
  "aiChecks",
  "replies",
  "boxes",
  "received",
  "inProgress",
  "overdue",
  "fromMembers",
  "fromAi",
  "autoHidden",
  "products",
  "comments",
  "flagged",
  "expiring",
  "alreadyVerified",
  "decisionChanged",
  "attention",
] as const;
export type FactKey = (typeof FACT_KEYS)[number];

export interface QueueDef {
  /** Also the message keys `queues.<id>.title` / `.text`. */
  id: string;
  section: SectionId;
  /** The section's part that holds this queue (`?part=`), if it has parts. */
  part?: string;
  group: GroupId;
  icon: IconName;
  /** Waiting longer than this many hours: the age turns amber, then red. */
  warnH: number;
  lateH: number;
  /** Who the queue waits on: staff (counts as "à décider") or the member (information). */
  waitsOn: "staff" | "member";
}

/**
 * One tile per queue, in reading order. `api.ts` has one loader per id (a typed record: a new
 * entry here without its loader does not compile).
 */
export const QUEUES = [
  {
    id: "claims_submitted",
    section: "claims",
    part: "submitted",
    group: "red",
    icon: "claims",
    warnH: 24,
    lateH: 48,
    waitsOn: "staff",
  },
  {
    id: "claims_final_review",
    section: "claims",
    part: "final_review",
    group: "red",
    icon: "sparkles",
    warnH: 12,
    lateH: 24,
    waitsOn: "staff",
  },
  {
    id: "claims_disputed",
    section: "claims",
    part: "disputed",
    group: "red",
    icon: "scale",
    warnH: 48,
    lateH: 96,
    waitsOn: "staff",
  },
  {
    id: "claims_evidence_requested",
    section: "claims",
    part: "evidence_requested",
    group: "red",
    icon: "timer",
    warnH: 72,
    lateH: 168,
    waitsOn: "member",
  },
  {
    id: "evidence",
    section: "evidence",
    group: "red",
    icon: "image",
    warnH: 12,
    lateH: 24,
    waitsOn: "staff",
  },
  {
    id: "appeals",
    section: "appeals",
    group: "red",
    icon: "returns",
    warnH: 48,
    lateH: 96,
    waitsOn: "staff",
  },
  {
    id: "tickets",
    section: "tickets",
    group: "amber",
    icon: "flag",
    warnH: 24,
    lateH: 48,
    waitsOn: "staff",
  },
  {
    id: "community",
    section: "community",
    group: "amber",
    icon: "bubbles",
    warnH: 12,
    lateH: 24,
    waitsOn: "staff",
  },
  {
    id: "market_reports",
    section: "market",
    part: "reports",
    group: "blue",
    icon: "tag",
    warnH: 24,
    lateH: 48,
    waitsOn: "staff",
  },
  {
    id: "market_products",
    section: "market",
    part: "products",
    group: "blue",
    icon: "box",
    warnH: 24,
    lateH: 48,
    waitsOn: "staff",
  },
  {
    id: "review_photos",
    section: "reviews",
    part: "photos",
    group: "blue",
    icon: "picture",
    warnH: 48,
    lateH: 96,
    waitsOn: "staff",
  },
  {
    id: "ratings",
    section: "reviews",
    part: "ratings",
    group: "blue",
    icon: "star",
    warnH: 48,
    lateH: 96,
    waitsOn: "staff",
  },
  {
    id: "ownership",
    section: "stores",
    part: "ownership",
    group: "blue",
    icon: "storefront",
    warnH: 24,
    lateH: 48,
    waitsOn: "staff",
  },
  {
    id: "scores",
    section: "stores",
    part: "tiers",
    group: "blue",
    icon: "shieldCheck",
    warnH: 48,
    lateH: 96,
    waitsOn: "staff",
  },
  {
    id: "watcher",
    section: "ai",
    part: "watcher",
    group: "mint",
    icon: "alert",
    warnH: 12,
    lateH: 24,
    waitsOn: "staff",
  },
] as const satisfies readonly QueueDef[];

export type Queue = (typeof QUEUES)[number];
export type QueueId = Queue["id"];

/* ---------------------------------------------------------------- ages */

export type AgeLevel = "fresh" | "warn" | "late";

/** Hours since an ISO date (0 for a date in the future or unreadable). */
export function ageHours(iso: string | null | undefined, now: number): number {
  const at = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(at)) return 0;
  return Math.max(0, (now - at) / 3_600_000);
}

export function ageLevel(hours: number, q: { warnH: number; lateH: number }): AgeLevel {
  if (hours >= q.lateH) return "late";
  if (hours >= q.warnH) return "warn";
  return "fresh";
}

/** A short age: minutes under an hour, hours under two days, then days. */
export function ageParts(hours: number): { unit: "min" | "h" | "d"; n: number } {
  if (hours < 1) return { unit: "min", n: Math.max(1, Math.round(hours * 60)) };
  if (hours < 48) return { unit: "h", n: Math.floor(hours) };
  return { unit: "d", n: Math.floor(hours / 24) };
}

/** Colour of an age (tokens only): muted, red once late (red is for what is late, not amber). */
export const AGE_TONE: Record<AgeLevel, string> = {
  fresh: "text-muted",
  warn: "text-muted",
  late: "text-red-text",
};

/* ---------------------------------------------------------------- queue summaries */

/** A text from the API in the three languages, or a plain one. */
export type Text = string | { fr: string; ar: string; en: string };

export function textIn(v: Text | null | undefined, locale: string): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  return (v as Record<string, string>)[locale] ?? v.fr ?? "";
}

/** The second lines the page writes in its own words (message keys `sub.<msg>`). */
export const SUB_MSGS = ["evidenceFrom", "stars", "attempts", "appealOn", "score"] as const;
export type SubMsg = (typeof SUB_MSGS)[number];

/** A line: the API's text, or one of the page's sentences with the API's values. */
export type Line = Text | { msg: SubMsg; values: Record<string, string | number> };

/** What a title holds when it is a code (read with the app's names for it). */
export type TitleKind = "evidence" | "watcher" | "tier";

/** One waiting item, as a tile or a row shows it. */
export interface WaitingItem {
  /** The item's id (shown short, copied whole). */
  id: string;
  /** When it started waiting (ISO). */
  at: string;
  title: Text;
  /** The title is a code of this kind (an evidence kind, an alert kind, a tier). */
  titleKind?: TitleKind | null;
  sub?: Line | null;
  /** A case number, a ticket number, a code. */
  ref?: string | null;
  href: string;
  /** Extra links (the claim of an evidence, the account, the public page). */
  links?: { key: LinkKey; href: string; external?: boolean }[];
}

/** The extra links an item may carry (message keys `links.<key>`). */
export const LINK_KEYS = [
  "claim",
  "account",
  "publicDispute",
  "store",
  "product",
  "post",
  "evidence",
  "storePage",
] as const;
export type LinkKey = (typeof LINK_KEYS)[number];

export interface QueueSummary {
  count: number;
  /** `count` is a lower bound: the API page was full. */
  more: boolean;
  /** Up to `HEAD_SIZE` items, oldest first. */
  head: WaitingItem[];
  facts: { key: FactKey; n: number; tone?: "warn" | "red" }[];
}

export const HEAD_SIZE = 5;

/** The waiting items, oldest first, cut to `HEAD_SIZE`. */
export function headOf(items: WaitingItem[], size = HEAD_SIZE): WaitingItem[] {
  return [...items].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, size);
}

/** Keep the facts that are not zero. */
export function factsOf(
  list: { key: FactKey; n: number; tone?: "warn" | "red" }[],
): QueueSummary["facts"] {
  return list.filter((f) => f.n > 0);
}

export function countText(count: number, more: boolean): string {
  return more ? `${count}+` : String(count);
}

/** What waits on staff, all queues together. */
export function totalWaiting(
  summaries: Partial<Record<string, QueueSummary | undefined>>,
  queues: readonly { id: string; waitsOn: "staff" | "member" }[] = QUEUES,
): { n: number; more: boolean } {
  let n = 0;
  let more = false;
  for (const q of queues) {
    const s = summaries[q.id];
    if (!s || q.waitsOn !== "staff") continue;
    n += s.count;
    more ||= s.more;
  }
  return { n, more };
}

/** The item that waits longest on staff, and its queue. */
export function oldestWaiting<Q extends { id: string; waitsOn: "staff" | "member" }>(
  summaries: Partial<Record<string, QueueSummary | undefined>>,
  queues: readonly Q[],
): { queue: Q; item: WaitingItem } | null {
  let best: { queue: Q; item: WaitingItem } | null = null;
  for (const q of queues) {
    const item = summaries[q.id]?.head[0];
    if (!item || q.waitsOn !== "staff") continue;
    if (!best || Date.parse(item.at) < Date.parse(best.item.at)) best = { queue: q, item };
  }
  return best;
}

/* ---------------------------------------------------------------- the top band */

/** The four numbers at the top of "Aujourd'hui" (message keys `band.<id>`). */
export const BAND = ["waiting", "oldest", "mine", "alerts"] as const;
export type BandId = (typeof BAND)[number];

/* ---------------------------------------------------------------- my work */

/** The claim stages a moderator may hold (`GET /moderation/claims?mine=true&stage=`). */
export const MY_STAGES = ["submitted", "final_review", "disputed", "evidence_requested"] as const;
export type MyStage = (typeof MY_STAGES)[number];

/* ---------------------------------------------------------------- keyboard */

/** The page's keys (shown with <Kbd> in the legend; message keys `shortcuts.<does>`). */
export const SHORTCUTS = [
  { key: "j", label: "J", does: "next" },
  { key: "k", label: "K", does: "prev" },
  { key: "Enter", label: "Enter", does: "open" },
  { key: "o", label: "O", does: "oldest" },
  { key: "r", label: "R", does: "refresh" },
  { key: "1", label: "1", does: "partToday" },
  { key: "2", label: "2", does: "partMine" },
  { key: "3", label: "3", does: "partNumbers" },
] as const;
export type ShortcutAction = (typeof SHORTCUTS)[number]["does"];

/** The action of a key press (none when a modifier is held). */
export function shortcutOf(e: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): ShortcutAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  return SHORTCUTS.find((s) => s.key === key)?.does ?? null;
}

/** J / K in a list: the next index, wrapping around; -1 for an empty list. */
export function stepIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (((current + delta) % length) + length) % length;
}

/** The overview reloads itself this often while the page is visible. */
export const REFRESH_MS = 60_000;

/* ---------------------------------------------------------------- platform numbers */

/** Days the chart can cover (`GET /admin/stats/timeseries?days=`). */
export const DAY_RANGES = [7, 30, 90] as const;
export type DayRange = (typeof DAY_RANGES)[number];

/** The lines of the claims chart, with their token colour (message keys `chart.<key>`). */
export const CHART_SERIES = [
  { key: "filed", color: "var(--line-hi)", shape: "bar" },
  { key: "approved", color: "var(--red)", shape: "line" },
  { key: "closed", color: "var(--green)", shape: "line" },
] as const;
export type SeriesKey = (typeof CHART_SERIES)[number]["key"];

/** The numbers of `GET /admin/stats` shown as tiles (message keys `stats.<key>`). */
export const STAT_TILES = [
  "users",
  "newUsers",
  "claimsNew",
  "lookups",
  "sanctions",
  "suspended",
] as const;
export type StatTile = (typeof STAT_TILES)[number];

/** The background work of `GET /admin/stats` queues (message keys `system.<key>`). */
export const SYSTEM_ROWS = [
  { key: "jobs_failing", tone: "red" },
  { key: "evidence_failed", tone: "red" },
  { key: "jobs_parked", tone: "warn" },
  { key: "jobs_waiting", tone: "muted" },
] as const;
export type SystemKey = (typeof SYSTEM_ROWS)[number]["key"];

/** Claim statuses (database codes; message keys `claimStatus.<code>`). */
export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
  "removed_by_moderation",
] as const;

/** Account roles (message keys `roles.<code>`). */
export const ROLES = ["user", "moderator", "admin"] as const;

/** Claim directions (message keys `directions.<code>`). */
export const DIRECTIONS = ["buyer_to_seller", "seller_to_buyer", "to_delivery"] as const;

/** Outcome categories of a closed claim (message keys `categories.<code>`). */
export const OUTCOME_CATEGORIES = ["resolved", "unanswered", "contested", "dismissed"] as const;

/** Platform-watcher alert kinds (message keys `watcherKinds.<code>`). */
export const WATCHER_KINDS = [
  "claim_spike",
  "vote_ring",
  "sybil_filing",
  "outbox_failing",
  "outbox_stuck",
  "claims_backlog",
  "final_review_backlog",
  "content_backlog",
] as const;

/**
 * A watcher alert's target as the API writes it ("facebook: @shop") in the app's form
 * ("Facebook · @shop"); any other text stays as it is.
 */
export function targetText(target: string): string {
  const m = /^([a-z][a-z0-9_]*): (.+)$/i.exec(target.trim());
  const platform = m?.[1];
  const rest = m?.[2];
  if (!platform || !rest) return target;
  return `${platform.charAt(0).toUpperCase()}${platform.slice(1)} · ${rest}`;
}

/** Brand names of the platforms: names, the same in every language (others: first letter up). */
const PLATFORM_NAMES: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  tayara: "Tayara",
  trustlinktn: "TrustLinkTN",
};

/** A platform's name; null when none was given ("unknown"): the page writes its own word. */
export function platformName(code: string | null | undefined): string | null {
  if (!code || code === "unknown") return null;
  return PLATFORM_NAMES[code] ?? code.charAt(0).toUpperCase() + code.slice(1);
}

/** What a lookup checked (`GET /admin/stats` lookups_24h; message keys `lookupKinds.<code>`). */
export const LOOKUP_KINDS = ["store", "phone"] as const;

/** The watcher alerts about the background work (shown with the system's numbers). */
export const SYSTEM_ALERT_KINDS: readonly string[] = ["outbox_failing", "outbox_stuck"];

/** Is `code` one of `list` (to read a message key built from an API code safely). */
export function known<T extends string>(list: readonly T[], code: string): code is T {
  return (list as readonly string[]).includes(code);
}

/** A record of counts, biggest first. */
export function sortedCounts(rec: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(rec ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function sumOf(rec: Record<string, number> | null | undefined): number {
  return Object.values(rec ?? {}).reduce((n, v) => n + v, 0);
}

/* ---------------------------------------------------------------- chart geometry */

/** A round top for an axis: 1, 2, 2.5 or 5 times a power of ten, at least `n` (1 for 0). */
export function niceMax(n: number): number {
  if (!(n > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}

/** Show a day label every `labelEvery(days)` days. */
export function labelEvery(days: number): number {
  if (days <= 10) return 1;
  if (days <= 31) return 5;
  return 15;
}

export interface ChartBox {
  width: number;
  height: number;
  /** Space for the axis numbers (start) and the day labels (bottom). */
  padStart: number;
  padBottom: number;
  padTop: number;
}

/** Close to the chart's width on a desktop screen, so its 10-unit texts read at about 11 px. */
export const CHART_BOX: ChartBox = {
  width: 860,
  height: 240,
  padStart: 34,
  padBottom: 24,
  padTop: 10,
};

/** The x of the centre of day `i` of `n`, and the width of one day's slot. */
export function dayX(i: number, n: number, box: ChartBox = CHART_BOX): { x: number; slot: number } {
  const inner = box.width - box.padStart;
  const slot = n > 0 ? inner / n : inner;
  return { x: box.padStart + slot * (i + 0.5), slot };
}

/** The y of a value on an axis that tops at `max`. */
export function valueY(v: number, max: number, box: ChartBox = CHART_BOX): number {
  const inner = box.height - box.padTop - box.padBottom;
  return box.padTop + inner - (Math.max(0, v) / (max || 1)) * inner;
}

/** An SVG path through points ("M x y L x y …"); empty for no point. */
export function linePath(points: readonly (readonly [number, number])[]): string {
  return points
    .map(([x, y], i) => `${i ? "L" : "M"}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`)
    .join(" ");
}

/** The axis numbers (0, half, top). */
export function axisTicks(max: number): number[] {
  const half = max / 2;
  return Number.isInteger(half) ? [0, half, max] : [0, max];
}

/* ---------------------------------------------------------------- the briefing's facts */

/** The facts of the briefing's numbers, in the order the rules write them (keys `brief.<key>`). */
export const BRIEF_KEYS = ["alerts", "waiting", "finalReview", "reports", "day"] as const;
export type BriefKey = (typeof BRIEF_KEYS)[number];

export interface BriefFact {
  key: BriefKey;
  values: Record<string, number | string>;
}

/**
 * The briefing's numbers (`stats` of `GET /ai/admin/briefing`) as facts the page writes in its own
 * words (the rules' lines are English): the same facts, the same order, nothing added.
 */
export function briefingFacts(stats: Record<string, unknown> | null | undefined): BriefFact[] {
  const s = stats ?? {};
  const num = (k: string) => (typeof s[k] === "number" ? (s[k] as number) : 0);
  const facts: BriefFact[] = [];
  const attention = num("open_attention_alerts");
  if (attention) {
    const alerts = (s.open_alerts ?? {}) as Record<string, number>;
    const kinds = [
      ...new Set(
        Object.keys(alerts)
          .filter((k) => k.endsWith(":attention"))
          .map((k) => k.split(":")[0] ?? k),
      ),
    ].sort();
    facts.push({ key: "alerts", values: { n: attention, kinds: kinds.join(", ") } });
  }
  const waiting = num("claims_waiting_review");
  if (waiting) {
    const h = s.oldest_waiting_hours;
    facts.push({ key: "waiting", values: { n: waiting, h: typeof h === "number" ? h : -1 } });
  }
  const final = num("waiting_final_review");
  if (final) facts.push({ key: "finalReview", values: { n: final } });
  const reports = (s.open_content_reports ?? {}) as Record<string, number>;
  const allReports = sumOf(reports);
  if (allReports) facts.push({ key: "reports", values: { n: allReports, ai: reports.ai ?? 0 } });
  facts.push({
    key: "day",
    values: {
      filed: num("claims_filed_24h"),
      fast: num("fast_tracked_24h"),
      posts: num("posts_24h"),
      comments: num("comments_24h"),
    },
  });
  return facts;
}

/** The last 7 days of the platform's days (administrators), when the last 24 hours were empty. */
export const LAST_7D = ["claims_filed", "claims_approved", "lookups"] as const;
export type Last7Key = (typeof LAST_7D)[number];

export function lastWeek(
  series: readonly { claims_filed: number; claims_approved: number; lookups: number }[],
): { key: Last7Key; n: number }[] {
  return LAST_7D.map((key) => ({ key, n: series.reduce((sum, d) => sum + (d[key] ?? 0), 0) }));
}

/** The numbers of the last 24 hours the briefing gives every staff member (keys `last24.<key>`). */
export const LAST_24H = [
  { key: "claims_filed_24h", icon: "claims" },
  { key: "fast_tracked_24h", icon: "sparkles" },
  { key: "posts_24h", icon: "bubbles" },
  { key: "comments_24h", icon: "chat" },
] as const satisfies readonly { key: string; icon: IconName }[];

/** The short form of an id (one rule for every staff page). */
export { shortId } from "@/lib/ids";
