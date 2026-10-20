import type { IconName } from "@/components/ui";
import { moderationHref } from "@/lib/routes";

export const PARTS = ["today", "mine", "numbers", "impact"] as const;
export type PartId = (typeof PARTS)[number];

export function parsePart(value: string | null | undefined): PartId {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as PartId) : "today";
}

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

export function sectionHref(section: SectionId, part?: string | null): string {
  const base = moderationHref(section);
  return part ? `${base}?part=${encodeURIComponent(part)}` : base;
}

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

export const SYSTEM_JOBS_HREF = sectionHref("system", "jobs");
export const SYSTEM_HEALTH_HREF = sectionHref("system", "health");
export const WORKER_COMMAND = "uv run arq app.workers.main.WorkerSettings";

export const GROUPS = ["red", "amber", "blue", "mint"] as const;
export type GroupId = (typeof GROUPS)[number];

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
  id: string;
  section: SectionId;
  part?: string;
  group: GroupId;
  icon: IconName;
  warnH: number;
  lateH: number;
  waitsOn: "staff" | "member";
}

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

export type AgeLevel = "fresh" | "warn" | "late";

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

export function ageParts(hours: number): { unit: "min" | "h" | "d"; n: number } {
  if (hours < 1) return { unit: "min", n: Math.max(1, Math.round(hours * 60)) };
  if (hours < 48) return { unit: "h", n: Math.floor(hours) };
  return { unit: "d", n: Math.floor(hours / 24) };
}

export const AGE_TONE: Record<AgeLevel, string> = {
  fresh: "text-muted",
  warn: "text-muted",
  late: "text-red-text",
};

export type Text = string | { fr: string; ar: string; en: string };

export function textIn(v: Text | null | undefined, locale: string): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  return (v as Record<string, string>)[locale] ?? v.fr ?? "";
}

export const SUB_MSGS = ["evidenceFrom", "stars", "attempts", "appealOn", "score"] as const;
export type SubMsg = (typeof SUB_MSGS)[number];

export type Line = Text | { msg: SubMsg; values: Record<string, string | number> };

export type TitleKind = "evidence" | "watcher" | "tier";

export interface WaitingItem {
  id: string;
  at: string;
  title: Text;
  titleKind?: TitleKind | null;
  sub?: Line | null;
  ref?: string | null;
  href: string;
  links?: { key: LinkKey; href: string; external?: boolean }[];
}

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
  more: boolean;
  head: WaitingItem[];
  facts: { key: FactKey; n: number; tone?: "warn" | "red" }[];
}

export const HEAD_SIZE = 5;

export function headOf(items: WaitingItem[], size = HEAD_SIZE): WaitingItem[] {
  return [...items].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, size);
}

export function factsOf(
  list: { key: FactKey; n: number; tone?: "warn" | "red" }[],
): QueueSummary["facts"] {
  return list.filter((f) => f.n > 0);
}

export function countText(count: number, more: boolean): string {
  return more ? `${count}+` : String(count);
}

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

export const BAND = ["waiting", "oldest", "mine", "alerts"] as const;
export type BandId = (typeof BAND)[number];

export const MY_STAGES = ["submitted", "final_review", "disputed", "evidence_requested"] as const;
export type MyStage = (typeof MY_STAGES)[number];

export const SHORTCUTS = [
  { key: "j", label: "J", does: "next" },
  { key: "k", label: "K", does: "prev" },
  { key: "Enter", label: "Enter", does: "open" },
  { key: "o", label: "O", does: "oldest" },
  { key: "r", label: "R", does: "refresh" },
  { key: "1", label: "1", does: "partToday" },
  { key: "2", label: "2", does: "partMine" },
  { key: "3", label: "3", does: "partNumbers" },
  { key: "4", label: "4", does: "partImpact" },
] as const;
export type ShortcutAction = (typeof SHORTCUTS)[number]["does"];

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

export function stepIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (((current + delta) % length) + length) % length;
}

export const REFRESH_MS = 60_000;

export const DAY_RANGES = [7, 30, 90] as const;
export type DayRange = (typeof DAY_RANGES)[number];

export const CHART_SERIES = [
  { key: "filed", color: "var(--line-hi)", shape: "bar" },
  { key: "approved", color: "var(--red)", shape: "line" },
  { key: "closed", color: "var(--green)", shape: "line" },
] as const;
export type SeriesKey = (typeof CHART_SERIES)[number]["key"];

export const STAT_TILES = [
  "users",
  "newUsers",
  "claimsNew",
  "lookups",
  "sanctions",
  "suspended",
] as const;
export type StatTile = (typeof STAT_TILES)[number];

export const SYSTEM_ROWS = [
  { key: "jobs_failing", tone: "red" },
  { key: "evidence_failed", tone: "red" },
  { key: "jobs_parked", tone: "warn" },
  { key: "jobs_waiting", tone: "muted" },
] as const;
export type SystemKey = (typeof SYSTEM_ROWS)[number]["key"];

export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
  "removed_by_moderation",
] as const;

export const ROLES = ["user", "moderator", "admin"] as const;

export const DIRECTIONS = ["buyer_to_seller", "seller_to_buyer", "to_delivery"] as const;

export const OUTCOME_CATEGORIES = ["resolved", "unanswered", "contested", "dismissed"] as const;

export const WATCHER_KINDS = [
  "claim_spike",
  "vote_ring",
  "sybil_filing",
  "outbox_failing",
  "outbox_stuck",
  "claims_backlog",
  "final_review_backlog",
  "content_backlog",
  "staff_access",
] as const;

export function targetText(target: string): string {
  const m = /^([a-z][a-z0-9_]*): (.+)$/i.exec(target.trim());
  const platform = m?.[1];
  const rest = m?.[2];
  if (!platform || !rest) return target;
  return `${platform.charAt(0).toUpperCase()}${platform.slice(1)} · ${rest}`;
}

const PLATFORM_NAMES: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  tayara: "Tayara",
  trustlinktn: "TrustLinkTN",
};

export function platformName(code: string | null | undefined): string | null {
  if (!code || code === "unknown") return null;
  return PLATFORM_NAMES[code] ?? code.charAt(0).toUpperCase() + code.slice(1);
}

export const LOOKUP_KINDS = ["store", "phone"] as const;

export const SYSTEM_ALERT_KINDS: readonly string[] = ["outbox_failing", "outbox_stuck"];

export function known<T extends string>(list: readonly T[], code: string): code is T {
  return (list as readonly string[]).includes(code);
}

export function sortedCounts(rec: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(rec ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function sumOf(rec: Record<string, number> | null | undefined): number {
  return Object.values(rec ?? {}).reduce((n, v) => n + v, 0);
}

export function niceMax(n: number): number {
  if (!(n > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}

export function labelEvery(days: number): number {
  if (days <= 10) return 1;
  if (days <= 31) return 5;
  return 15;
}

export interface ChartBox {
  width: number;
  height: number;
  padStart: number;
  padBottom: number;
  padTop: number;
}

export const CHART_BOX: ChartBox = {
  width: 860,
  height: 240,
  padStart: 34,
  padBottom: 24,
  padTop: 10,
};

export function dayX(i: number, n: number, box: ChartBox = CHART_BOX): { x: number; slot: number } {
  const inner = box.width - box.padStart;
  const slot = n > 0 ? inner / n : inner;
  return { x: box.padStart + slot * (i + 0.5), slot };
}

export function valueY(v: number, max: number, box: ChartBox = CHART_BOX): number {
  const inner = box.height - box.padTop - box.padBottom;
  return box.padTop + inner - (Math.max(0, v) / (max || 1)) * inner;
}

export function linePath(points: readonly (readonly [number, number])[]): string {
  return points
    .map(([x, y], i) => `${i ? "L" : "M"}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`)
    .join(" ");
}

export function axisTicks(max: number): number[] {
  const half = max / 2;
  return Number.isInteger(half) ? [0, half, max] : [0, max];
}

export const BRIEF_KEYS = ["alerts", "waiting", "finalReview", "reports", "day"] as const;
export type BriefKey = (typeof BRIEF_KEYS)[number];

export interface BriefFact {
  key: BriefKey;
  values: Record<string, number | string>;
}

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

export const LAST_7D = ["claims_filed", "claims_approved", "lookups"] as const;
export type Last7Key = (typeof LAST_7D)[number];

export function lastWeek(
  series: readonly { claims_filed: number; claims_approved: number; lookups: number }[],
): { key: Last7Key; n: number }[] {
  return LAST_7D.map((key) => ({ key, n: series.reduce((sum, d) => sum + (d[key] ?? 0), 0) }));
}

export const LAST_24H = [
  { key: "claims_filed_24h", icon: "claims" },
  { key: "fast_tracked_24h", icon: "sparkles" },
  { key: "posts_24h", icon: "bubbles" },
  { key: "comments_24h", icon: "chat" },
] as const satisfies readonly { key: string; icon: IconName }[];

export { shortId } from "@/lib/ids";
