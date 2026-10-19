import type { IconName } from "@/components/ui";
import type { components } from "@/lib/api";

export type ModItem = components["schemas"]["ModerationItemOut"];
export type ModStats = components["schemas"]["ModerationStatsOut"];
export type ModReport = components["schemas"]["ModReportOut"];
export type ContentDecision = components["schemas"]["DecisionIn"]["action"];
export type Proposal = components["schemas"]["AdminProposalOut"];
export type ProposalDecision = components["schemas"]["ProposalDecisionIn"]["decision"];
export type Community = components["schemas"]["CommunityOut"];
export type AnimateurRow = components["schemas"]["AnimateurRowOut"];
export type TextCheck = components["schemas"]["TextCheckOut"];

export const PARTS = ["content", "proposals", "animateurs"] as const;
export type PartId = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): PartId {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as PartId) : "content";
}

export const CONTENT_STATUSES = ["open", "actioned", "dismissed"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const CONTENT_SOURCES = ["all", "user", "ai", "animateur"] as const;
export type ContentSource = (typeof CONTENT_SOURCES)[number];

export const TARGET_TYPES = ["all", "post", "comment"] as const;
export type TargetFilter = (typeof TARGET_TYPES)[number];
export type TargetType = Exclude<TargetFilter, "all">;

export const SOURCE_COUNT: Partial<Record<ContentSource, keyof ModStats>> = {
  all: "open_items",
  user: "open_user_items",
  ai: "open_ai_items",
};

export const REASON_CODES = [
  "accusation",
  "offensive",
  "personal_info",
  "scam_ad",
  "spam",
  "other",
] as const;
export const KIND_CODES = [
  "discussion",
  "question",
  "shared_dispute",
  "shared_product",
  "store_post",
  "comment",
] as const;
export const CONTENT_STATES = ["visible", "hidden", "removed", "author_deleted"] as const;
export const HIDDEN_BY = ["reports", "animateur", "moderator"] as const;
export const REPORT_SOURCES = ["user", "ai", "animateur"] as const;
export const REPORT_STATES = ["open", "actioned", "dismissed"] as const;
export const AI_FLAG_CODES = ["photo_seen_elsewhere", "accusation", "insult"] as const;
export const PHOTO_FACTS = ["registered_original_of", "seen_earlier_on"] as const;
export const MEDIA_CHECKS = ["ok", "flag", "masked", "not_checked"] as const;
export const AUTHOR_STATES = ["active", "suspended", "deleted"] as const;
export const ROLES = ["user", "moderator", "admin"] as const;

export function isKnown<T extends string>(list: readonly T[], code: string | null | undefined) {
  return (list as readonly string[]).includes(code ?? "");
}

export interface DecisionDef<Id extends string = string> {
  id: Id;
  key: string;
  icon: IconName;
  variant: "primary" | "outline" | "secondary";
  needsReason: boolean;
  heavy: boolean;
}

export const CONTENT_DECISIONS: readonly DecisionDef<ContentDecision>[] = [
  {
    id: "dismiss",
    key: "d",
    icon: "check",
    variant: "secondary",
    needsReason: false,
    heavy: false,
  },
  { id: "hide", key: "h", icon: "eyeOff", variant: "outline", needsReason: true, heavy: false },
  { id: "remove", key: "r", icon: "close", variant: "primary", needsReason: true, heavy: true },
  { id: "restore", key: "u", icon: "eye", variant: "outline", needsReason: false, heavy: false },
];

export const CONTENT_READY: Record<ContentDecision, readonly string[]> = {
  dismiss: ["rulesOk", "factsOnly", "notAd"],
  hide: ["phone", "label", "spam", "offTopic", "personal"],
  remove: ["phone", "label", "spam", "photo", "offensive"],
  restore: ["checked", "mistake", "fixed"],
};

export const REASON_MIN = 5;
export const REASON_MAX = 2000;

export function openReports(item: Pick<ModItem, "reports">): number {
  return item.reports.filter((r) => r.status === "open").length;
}

type RemovalFacts = Partial<Pick<ModItem, "removed_by" | "author_deleted">>;

export function shownState(item: Pick<ModItem, "status"> & RemovalFacts): string {
  return item.status === "removed" && item.removed_by === "author" ? "author_deleted" : item.status;
}

export function takenOver(item: Pick<ModItem, "status"> & RemovalFacts): boolean {
  return item.status === "removed" && item.removed_by === "moderator" && !!item.author_deleted;
}

export function decisionsFor(
  item: Pick<ModItem, "status" | "hidden_by" | "reports" | "can_decide"> & RemovalFacts,
): readonly DecisionDef<ContentDecision>[] {
  if (!item.can_decide) return [];
  const open = openReports(item) > 0;
  return CONTENT_DECISIONS.filter((d) => {
    switch (d.id) {
      case "dismiss":
        return open;
      case "hide":
        return (
          item.status === "visible" || (item.status === "hidden" && item.hidden_by !== "moderator")
        );
      case "remove":
        return item.status !== "removed" || item.removed_by === "author";
      case "restore":
        return item.status !== "visible" && !item.author_deleted;
    }
  });
}

export function mainReasonCode(item: Pick<ModItem, "reports" | "reasons">): string | null {
  const counts = new Map<string, number>();
  for (const r of item.reports)
    if (r.status === "open") counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  let best: string | null = null;
  let most = 0;
  for (const [code, n] of counts)
    if (n > most) {
      best = code;
      most = n;
    }
  return best ?? item.reasons[0]?.code ?? null;
}

export interface AiFlag {
  code: string;
  model: string | null;
  matches: {
    mediaId: string | null;
    fact: string | null;
    platform: string | null;
    handle: string | null;
    url: string | null;
    firstSeen: string | null;
  }[];
}

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

export const AI_NOTE_CODES = [
  "reads_as",
  "photo_registered_elsewhere",
  "photo_seen_earlier",
] as const;

export interface AiNoteWords {
  key: (typeof AI_NOTE_CODES)[number] | "reads_as_external";
  values: { label: string; confidence: number | null; count: number };
  words: string[];
  where: string | null;
}

export function aiNoteOf(
  report: Pick<ModReport, "source" | "note_code" | "note_params">,
): AiNoteWords | null {
  if (report.source !== "ai" || !isKnown(AI_NOTE_CODES, report.note_code)) return null;
  const p = (report.note_params ?? {}) as Record<string, unknown>;
  const confidence = typeof p.confidence === "number" ? p.confidence : null;
  const code = report.note_code as (typeof AI_NOTE_CODES)[number];
  return {
    key: code === "reads_as" && confidence === null ? "reads_as_external" : code,
    values: {
      label: str(p.label) ?? "other",
      confidence,
      count: typeof p.count === "number" ? p.count : 1,
    },
    words: Array.isArray(p.words) ? p.words.map(String).filter(Boolean) : [],
    where: str(p.where),
  };
}

export function aiFlags(facts: Record<string, unknown> | null | undefined): AiFlag[] {
  const flags = facts?.flags;
  if (!Array.isArray(flags)) return [];
  return flags.flatMap((f): AiFlag[] => {
    if (!f || typeof f !== "object") return [];
    const o = f as Record<string, unknown>;
    const code = str(o.code);
    if (!code) return [];
    const matches = Array.isArray(o.matches) ? o.matches : [];
    return [
      {
        code,
        model: str(o.model),
        matches: matches
          .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
          .map((m) => ({
            mediaId: str(m.media_id),
            fact: str(m.fact),
            platform: str(m.platform),
            handle: str(m.handle),
            url: str(m.url),
            firstSeen: str(m.first_seen),
          })),
      },
    ];
  });
}

export const PROPOSAL_STATUSES = ["pending", "accepted", "refused", "all"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROPOSAL_DECISIONS: readonly DecisionDef<ProposalDecision>[] = [
  { id: "accept", key: "a", icon: "check", variant: "primary", needsReason: true, heavy: true },
  { id: "refuse", key: "r", icon: "close", variant: "outline", needsReason: true, heavy: true },
];

export const PROPOSAL_READY: Record<ProposalDecision, readonly string[]> = {
  accept: ["useful", "asked", "category"],
  refuse: ["exists", "narrow", "people", "offTopic"],
};

export const COMMUNITY_FILTERS = ["all", "active", "archived"] as const;
export type CommunityFilter = (typeof COMMUNITY_FILTERS)[number];

export function communityFilter(c: Pick<Community, "archived">, f: CommunityFilter): boolean {
  return f === "all" || (f === "archived") === c.archived;
}

export type CommunityAction = "archive" | "unarchive" | "takeOff";

export const COMMUNITY_DECISIONS: readonly DecisionDef<"archive" | "unarchive">[] = [
  { id: "archive", key: "x", icon: "padlock", variant: "outline", needsReason: false, heavy: true },
  { id: "unarchive", key: "x", icon: "reset", variant: "outline", needsReason: false, heavy: true },
];

export const NAME_KEY = "n";

export const ARCHIVE_READY = ["quiet", "merged", "season"] as const;

export function splitAnimateurs(rows: readonly AnimateurRow[]): {
  current: AnimateurRow[];
  past: AnimateurRow[];
} {
  const by = (k: "named_at" | "removed_at") => (a: AnimateurRow, b: AnimateurRow) =>
    Date.parse(b[k] ?? "") - Date.parse(a[k] ?? "");
  return {
    current: rows.filter((r) => !r.removed_at).sort(by("named_at")),
    past: rows.filter((r) => !!r.removed_at).sort(by("removed_at")),
  };
}

export function cleanNickname(v: string): string {
  return v.trim().replace(/^@+/, "").trim();
}

export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function words(text: string): Set<string> {
  return new Set(
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3),
  );
}

export function similarCommunities<T extends Pick<Community, "name" | "slug">>(
  name: string,
  communities: readonly T[],
): T[] {
  const mine = words(name);
  const slug = slugify(name);
  if (mine.size === 0 && !slug) return [];
  return communities.filter((c) => {
    if (slug && c.slug === slug) return true;
    const theirs = words(`${c.name} ${c.slug.replace(/-/g, " ")}`);
    for (const w of mine) if (theirs.has(w)) return true;
    return false;
  });
}

export function categoriesOf(communities: readonly Pick<Community, "category">[]): string[] {
  const seen: string[] = [];
  for (const c of communities) if (c.category && !seen.includes(c.category)) seen.push(c.category);
  return seen;
}

export function itemKey(item: Pick<ModItem, "target_type" | "target_id">): string {
  return `${item.target_type}:${item.target_id}`;
}

export function parseItemKey(key: string | null): { type: TargetType; id: string } | null {
  if (!key) return null;
  const at = key.indexOf(":");
  if (at < 1) return null;
  const type = key.slice(0, at);
  const id = key.slice(at + 1);
  if ((type !== "post" && type !== "comment") || !/^[0-9a-f-]{32,36}$/i.test(id)) return null;
  return { type, id };
}

export function moveKey(
  keys: readonly string[],
  current: string | null,
  delta: number,
): string | null {
  if (keys.length === 0) return null;
  const at = current ? keys.indexOf(current) : -1;
  if (at === -1) return keys[delta < 0 ? keys.length - 1 : 0] ?? null;
  return keys[Math.min(keys.length - 1, Math.max(0, at + delta))] ?? null;
}

export function nextAfter(keys: readonly string[], current: string | null): string | null {
  if (!current) return keys[0] ?? null;
  const at = keys.indexOf(current);
  if (at === -1) return keys[0] ?? null;
  return keys[at + 1] ?? keys[at - 1] ?? null;
}

export const AGE_THRESHOLDS = {
  content: { warn: 12, red: 48 },
  proposals: { warn: 72, red: 168 },
} as const;
export type AgeLevel = "ok" | "warn" | "red";

export function ageLevel(
  since: string | null | undefined,
  now: number,
  limits: { warn: number; red: number },
): AgeLevel {
  if (!since) return "ok";
  const hours = (now - Date.parse(since)) / 3_600_000;
  if (!(hours >= 0)) return "ok";
  return hours >= limits.red ? "red" : hours >= limits.warn ? "warn" : "ok";
}

export const AGE_CLASS: Record<AgeLevel, string> = {
  ok: "text-faint",
  warn: "text-warn-text",
  red: "text-red-text",
};

export { shortId } from "@/lib/ids";

export function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => (f ?? "").toLowerCase().includes(q));
}

export type Mark = "phone" | "word";
export interface Segment {
  text: string;
  mark?: Mark;
}

export function spanMark(check: Pick<TextCheck, "blocked_code"> | null): Mark {
  return check?.blocked_code === "phone_number_not_allowed" ? "phone" : "word";
}

export function markText(
  text: string,
  spans: readonly { start: number; end: number }[],
  mark: Mark,
  labelWords: readonly string[],
): Segment[] {
  const marks: { start: number; end: number; mark: Mark }[] = spans
    .filter((s) => s.end > s.start && s.start >= 0 && s.end <= text.length)
    .map((s) => ({ start: s.start, end: s.end, mark }));
  const lower = text.toLowerCase();
  for (const raw of labelWords) {
    const w = raw.toLowerCase();
    if (!w) continue;
    for (let at = lower.indexOf(w); at !== -1; at = lower.indexOf(w, at + w.length))
      marks.push({ start: at, end: at + w.length, mark: "word" });
  }
  marks.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Segment[] = [];
  let pos = 0;
  for (const m of marks) {
    if (m.start < pos) continue;
    if (m.start > pos) out.push({ text: text.slice(pos, m.start) });
    out.push({ text: text.slice(m.start, m.end), mark: m.mark });
    pos = m.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

export function sliceSegments(segments: readonly Segment[], start: number, end: number): Segment[] {
  const out: Segment[] = [];
  let pos = 0;
  for (const s of segments) {
    const from = Math.max(start, pos);
    const to = Math.min(end, pos + s.text.length);
    if (to > from) out.push({ ...s, text: s.text.slice(from - pos, to - pos) });
    pos += s.text.length;
  }
  return out;
}

export function checkedText(item: Pick<ModItem, "target_type" | "content">): {
  text: string;
  titleEnd: number;
} {
  if (item.target_type === "comment") return { text: item.content.body, titleEnd: 0 };
  return {
    text: `${item.content.title}\n${item.content.body}`,
    titleEnd: item.content.title.length,
  };
}

export const NAV_SHORTCUTS = [
  { keys: ["J"], id: "next" },
  { keys: ["K"], id: "prev" },
  { keys: ["Enter"], id: "open" },
  { keys: ["/"], id: "search" },
  { keys: ["Esc"], id: "back" },
] as const;
