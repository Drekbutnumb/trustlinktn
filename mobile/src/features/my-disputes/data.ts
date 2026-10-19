import type { IconName } from "@/components/ui";
import type { components } from "@/lib/api";
import type { ThemeColors } from "@/theme";

import type { ClaimCounts, ClaimDraft, FollowedDispute, MyClaim } from "./web/api";
import {
  draftAbout,
  draftChecks,
  emptyOf,
  matches,
  showsGroup,
  type DraftCheck,
  type DraftData,
  type EmptyKey,
  type Filter,
  type NextStep,
  type Tab,
} from "./web/rules";

export {
  FOLLOWED_STATUSES,
  followedEvents,
  nextFilter,
  nextStepOf,
  TILES,
  type DraftCheck,
  type EmptyKey,
  type Filter,
  type FollowedEvent,
  type NextStep,
  type Tab,
} from "./web/rules";

type Schemas = components["schemas"];
export type Todo = Schemas["TodoOut"];
export type Entry = Schemas["EntryOut"];
export type Turn = Schemas["TurnOut"];

export const TABS: readonly Tab[] = ["all", "filed", "about", "followed"];

export type Group = "due" | "open" | "done";
export const GROUPS: readonly Group[] = ["due", "open", "done"];

export const OPEN_STATUSES: ReadonlySet<string> = new Set([
  "submitted",
  "awaiting_response",
  "disputed",
]);

export type PublicState = "unverified" | "final_review" | "verified";
export const STATE_LOOKS: Record<
  PublicState,
  { icon: IconName; tone: keyof ThemeColors; dashed: boolean }
> = {
  verified: { icon: "verify", tone: "green", dashed: false },
  final_review: { icon: "sparkles", tone: "warnText", dashed: false },
  unverified: { icon: "clock", tone: "muted", dashed: true },
};

export const FACTS = ["amount", "date", "type", "number"] as const;
export type FactId = (typeof FACTS)[number];

export const NEXT_TONE: Record<NextStep["tone"], keyof ThemeColors> = {
  yours: "redText",
  waiting: "muted",
  ending: "green",
};

export interface Row {
  claim: MyClaim;
  mine: boolean;
  todo: Todo | null;
}

export function buildRows(filed: MyClaim[], about: MyClaim[], todos: readonly Todo[]): Row[] {
  const due = new Map<string, Todo>();
  for (const item of todos)
    if (item.claim_id && !due.has(item.claim_id)) due.set(item.claim_id, item);
  return [
    ...filed.map((claim) => ({ claim, mine: true, todo: due.get(claim.id) ?? null })),
    ...about.map((claim) => ({ claim, mine: false, todo: due.get(claim.id) ?? null })),
  ];
}

export function matchesQuery(row: Row, q: string): boolean {
  return matches(
    q,
    row.claim.title,
    row.claim.case_number,
    row.mine ? row.claim.target?.name : null,
  );
}

export function inTab(row: Row, tab: Tab): boolean {
  if (tab === "all") return true;
  if (tab === "filed") return row.mine;
  if (tab === "about") return !row.mine;
  return false;
}

export function filterRows(rows: readonly Row[], tab: Tab, q: string): Row[] {
  return rows.filter((r) => inTab(r, tab) && matchesQuery(r, q));
}

export function groupOf(row: Row): Group {
  if (row.todo) return "due";
  return OPEN_STATUSES.has(row.claim.status) ? "open" : "done";
}

export function groupRows(rows: readonly Row[]): Record<Group, Row[]> {
  const out: Record<Group, Row[]> = { due: [], open: [], done: [] };
  for (const r of rows) out[groupOf(r)].push(r);
  return out;
}

export type StatusKey = "submitted" | "awaiting_response" | "disputed" | "resolved" | "closed";
export function statusKey(status: string): StatusKey {
  if (OPEN_STATUSES.has(status)) return status as StatusKey;
  return status === "resolved_by_agreement" ? "resolved" : "closed";
}

export function timeLeft(
  deadline: string | null | undefined,
  now: number,
): { d: number; h: number } | null {
  if (!deadline) return null;
  const at = Date.parse(deadline);
  if (Number.isNaN(at)) return null;
  const hours = Math.floor(Math.max(0, at - now) / 3_600_000);
  return { d: Math.floor(hours / 24), h: hours % 24 };
}

export function initialsOf(name: string): string {
  return name
    .replace(/^@/, "")
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function whoOf(row: Row): string {
  return (row.mine ? row.claim.target?.name : null) ?? "";
}

export function isUnread(
  moved: boolean,
  key: string,
  seen: ReadonlySet<string>,
  seenAll: boolean,
): boolean {
  return moved && !seenAll && !seen.has(key);
}

export const followedKey = (caseNumber: string): string => `case:${caseNumber}`;

export function sideCounts(entries: readonly Entry[], role: string): { n: number; p: number } {
  const own = entries.filter((e) => e.role === role);
  return { n: own.length, p: own.reduce((k, e) => k + (e.evidence?.length ?? 0), 0) };
}

export function otherRole(me: string): "claimant" | "respondent" {
  return me === "claimant" ? "respondent" : "claimant";
}

export function turnSpan(
  turn: Pick<Turn, "started_at" | "deadline"> | null | undefined,
  now: number,
): number | null {
  if (!turn?.started_at || !turn.deadline) return null;
  const start = Date.parse(turn.started_at);
  const end = Date.parse(turn.deadline);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

export function turnsUsed(turn: Pick<Turn, "turns_used"> | null | undefined, me: string): number {
  return (turn?.turns_used as Record<string, number> | null | undefined)?.[me] ?? 0;
}

export function eventKey(role: string, me: string): "event.you" | "event.mod" | "event.other" {
  if (role === me) return "event.you";
  return role === "moderator" ? "event.mod" : "event.other";
}

export function lastEvents<T>(entries: readonly T[], n = 3): T[] {
  return entries.slice(-n).reverse();
}

export function proofsOf(entries: readonly Entry[]): Entry["evidence"] {
  return entries.flatMap((e) => e.evidence ?? []);
}

export function nextWords(step: NextStep): {
  kicker: "yourTurn" | "next.k.ending" | "next.k.waiting";
  text: string;
  cta: "reply" | "cta.answer" | "cta.proof" | null;
  tone: keyof ThemeColors;
  icon: IconName;
} {
  const kicker =
    step.tone === "yours"
      ? "yourTurn"
      : step.tone === "ending"
        ? "next.k.ending"
        : "next.k.waiting";
  const text = step.key === "yourReply" ? "replyBefore" : `next.${step.key}`;
  const cta = step.cta === "reply" ? "reply" : step.cta ? (`cta.${step.cta}` as const) : null;
  const tone = step.key === "decided" || step.key === "removed" ? "stepBlue" : NEXT_TONE[step.tone];
  const icon: IconName =
    step.deal || step.key === "dealMine"
      ? "deal"
      : step.key === "resolved"
        ? "check"
        : step.tone === "ending" || step.key === "review" || step.key === "limit"
          ? "scale"
          : "clock";
  return { kicker, text, cta, tone, icon };
}

export interface DraftView {
  title: string | null;
  named: string;
  about: "store" | "number" | "company" | "buyer";
  checks: DraftCheck[];
  done: number;
}

export function draftView(
  draft: Pick<ClaimDraft, "data" | "evidence">,
  minPhotos: number,
  today: string,
): DraftView {
  const raw = (draft.data ?? {}) as Record<string, unknown>;
  const text = (key: keyof DraftData) => (typeof raw[key] === "string" ? raw[key] : undefined);
  const data: DraftData = {
    about: text("about"),
    title: text("title"),
    text: text("text"),
    incidentDate: text("incidentDate"),
    targetInput: text("targetInput"),
  };
  const about = draftAbout(data);
  const named = about === "store" || about === "company" ? (data.targetInput ?? "").trim() : "";
  const photos = (draft.evidence ?? []).filter((e) => e.mime?.startsWith("image/")).length;
  const checks = draftChecks(data, photos, minPhotos, today);
  const title = typeof data.title === "string" && data.title.trim() ? data.title : null;
  return { title, named, about, checks, done: checks.filter((c) => c.ok).length };
}

export function minPhotosOf(limits: unknown): number {
  const n = (limits as Record<string, unknown> | null | undefined)?.claim_min_photos;
  return typeof n === "number" && n > 0 ? n : 1;
}

export function filterFollowed(
  list: readonly FollowedDispute[],
  q: string,
  titleOf: (d: FollowedDispute) => string,
): FollowedDispute[] {
  return list.filter((d) => matches(q, d.case_number, d.respondent?.name, titleOf(d)));
}

export function tileCount(
  count: "to_answer" | "open" | "finished" | "drafts",
  counts: ClaimCounts | null,
  drafts: readonly ClaimDraft[] | null,
): number | null {
  if (count === "drafts") return counts?.drafts ?? (drafts ? drafts.length : null);
  return counts ? counts[count] : null;
}

export function tileSub(n: number | null): "zero" | "sub" {
  return n === 0 ? "zero" : "sub";
}

export function tabCounts(
  rows: readonly Row[] | null,
  counts: ClaimCounts | null,
  followed: readonly FollowedDispute[] | null,
): Record<Tab, number | null> {
  return {
    all: rows ? rows.length : null,
    filed: rows ? rows.filter((r) => r.mine).length : null,
    about: rows ? rows.filter((r) => !r.mine).length : null,
    followed: counts?.followed ?? followed?.length ?? null,
  };
}

export type ListItem =
  | {
      kind: "head";
      key: string;
      group: Group | "drafts";
      n: number;
      foldable: boolean;
      open: boolean;
    }
  | { kind: "claim"; key: string; row: Row; group: Group }
  | { kind: "draft"; key: string; draft: ClaimDraft }
  | { kind: "followed"; key: string; dispute: FollowedDispute }
  | { kind: "more"; key: string }
  | { kind: "empty"; key: string; which: EmptyKey }
  | { kind: "loading"; key: string };

export interface ListInput {
  rows: readonly Row[] | null;
  drafts: readonly ClaimDraft[];
  followed: readonly FollowedDispute[] | null;
  followedMore: boolean;
  counts: ClaimCounts | null;
  tab: Tab;
  q: string;
  filter: Filter;
  doneOpen: boolean;
  store: boolean;
  followedTitle: (d: FollowedDispute) => string;
}

export function buildItems(input: ListInput): ListItem[] {
  const { rows, drafts, followed, tab, q, filter, doneOpen } = input;
  const all = rows ?? [];
  const inThisTab = all.filter((r) => inTab(r, tab));
  const followedCount = tabCounts(rows, input.counts, followed).followed;
  const empty = (): ListItem[] => [
    {
      kind: "empty",
      key: "empty",
      which: emptyOf({
        nothingYet: rows !== null && all.length === 0 && drafts.length === 0 && !followedCount,
        query: q,
        filter,
        tab,
        tabHasAny: tab === "followed" ? (followed ?? []).length > 0 : inThisTab.length > 0,
        store: input.store,
      }),
    },
  ];

  if (tab === "followed") {
    if (followed === null) return [{ kind: "loading", key: "loading" }];
    const list = filterFollowed(followed, q, input.followedTitle);
    if (list.length === 0) return empty();
    const items: ListItem[] = list.map((d) => ({
      kind: "followed",
      key: `f-${d.case_number}`,
      dispute: d,
    }));
    if (input.followedMore && !q.trim()) items.push({ kind: "more", key: "more" });
    return items;
  }
  if (rows === null) return [{ kind: "loading", key: "loading" }];

  const groups = groupRows(inThisTab.filter((r) => matchesQuery(r, q)));
  const draftsShown =
    (filter === "all" || filter === "drafts") && tab === "all" && !q.trim() ? drafts : [];
  const items: ListItem[] = [];
  for (const g of GROUPS) {
    const list = showsGroup(filter, g) ? groups[g] : [];
    if (list.length === 0) continue;
    const foldable = g === "done" && filter !== "done";
    const open = !foldable || doneOpen;
    items.push({ kind: "head", key: `h-${g}`, group: g, n: list.length, foldable, open });
    if (open)
      for (const row of list)
        items.push({ kind: "claim", key: `c-${row.claim.id}`, row, group: g });
  }
  if (draftsShown.length > 0) {
    items.push({
      kind: "head",
      key: "h-drafts",
      group: "drafts",
      n: draftsShown.length,
      foldable: false,
      open: true,
    });
    for (const d of draftsShown) items.push({ kind: "draft", key: `d-${d.id}`, draft: d });
  }
  return items.length === 0 ? empty() : items;
}

export function unfoldedId(choice: string | null, items: readonly ListItem[]): string | null {
  if (choice === "none") return null;
  if (choice !== null) return choice;
  const first = items.find((i) => i.kind === "claim" && i.group === "due");
  return first && first.kind === "claim" ? first.row.claim.id : null;
}
