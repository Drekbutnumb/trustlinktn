/**
 * "Mes litiges" on the phone: the lists and the pure rules of the website's screen
 * (frontend/src/features/my-disputes/components/MyDisputesScreen.tsx), kept here as data arrays and
 * small functions so the screen stays thin and the rules are tested. Drawing: disputes-desktop.
 */
import type { IconName } from "@/components/ui";
import type { components } from "@/lib/api";
import type { ThemeColors } from "@/theme";

import type { ClaimCounts, ClaimDraft, FollowedDispute, MyClaim } from "./web/api";

type Schemas = components["schemas"];
export type Todo = Schemas["TodoOut"];
export type Entry = Schemas["EntryOut"];
export type Turn = Schemas["TurnOut"];

/* ---------------------------------------------------------------- lists */

/** The website's tabs (words `myDisputes.tabs.<id>`). */
export type Tab = "all" | "filed" | "about" | "followed";
export const TABS: readonly Tab[] = ["all", "filed", "about", "followed"];

/** The groups of the list, in the website's order (words `myDisputes.groups.<id>`). */
export type Group = "due" | "open" | "done";
export const GROUPS: readonly Group[] = ["due", "open", "done"];

/** What a tap on one of the four numbers shows (drawing: the tiles are filters). */
export type Filter = "all" | Group | "drafts";

export type TileId = "toAnswer" | "open" | "finished" | "drafts";
export interface TileDef {
  id: TileId;
  filter: Exclude<Filter, "all">;
  /** Red when it is not zero (it waits for you). */
  hot: boolean;
}
/** The four numbers (words `myDisputes.tiles.<id>.k` / `.sub`). */
export const TILES: readonly TileDef[] = [
  { id: "toAnswer", filter: "due", hot: true },
  { id: "open", filter: "open", hot: false },
  { id: "finished", filter: "done", hot: false },
  { id: "drafts", filter: "drafts", hot: false },
];

/** A claim still running (the website's `OPEN`). */
export const OPEN_STATUSES: ReadonlySet<string> = new Set([
  "submitted",
  "awaiting_response",
  "disputed",
]);

export type PublicState = "unverified" | "final_review" | "verified";
/** How a public state looks (drawing's badges; words `myDisputes.followed.state.<id>`). */
export const STATE_LOOKS: Record<
  PublicState,
  { icon: IconName; tone: keyof ThemeColors; dashed: boolean }
> = {
  verified: { icon: "verify", tone: "green", dashed: false },
  final_review: { icon: "sparkles", tone: "warnText", dashed: false },
  unverified: { icon: "clock", tone: "muted", dashed: true },
};

/** The facts of an unfolded row (words `myDisputes.row.facts.<id>`). */
export const FACTS = ["amount", "date", "type", "number"] as const;
export type FactId = (typeof FACTS)[number];

/* ---------------------------------------------------------------- rows */

export interface Row {
  claim: MyClaim;
  /** Filed by me (else: about me). */
  mine: boolean;
  /** What waits for me on it (`GET /me/todo`), with its deadline. */
  todo: Todo | null;
}

/** Filed by me, then about me, each with what waits for me on it. */
export function buildRows(filed: MyClaim[], about: MyClaim[], todos: readonly Todo[]): Row[] {
  const due = new Map<string, Todo>();
  for (const item of todos)
    if (item.claim_id && !due.has(item.claim_id)) due.set(item.claim_id, item);
  return [
    ...filed.map((claim) => ({ claim, mine: true, todo: due.get(claim.id) ?? null })),
    ...about.map((claim) => ({ claim, mine: false, todo: due.get(claim.id) ?? null })),
  ];
}

/** The website's search: the title or the case number. */
export function matchesQuery(row: Row, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return (
    row.claim.title.toLowerCase().includes(needle) ||
    (row.claim.case_number ?? "").toLowerCase().includes(needle)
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

/** À vous (something waits for me), en cours (still open), terminés. */
export function groupOf(row: Row): Group {
  if (row.todo) return "due";
  return OPEN_STATUSES.has(row.claim.status) ? "open" : "done";
}

export function groupRows(rows: readonly Row[]): Record<Group, Row[]> {
  const out: Record<Group, Row[]> = { due: [], open: [], done: [] };
  for (const r of rows) out[groupOf(r)].push(r);
  return out;
}

/** The status word of a row without a to-do (words `myDisputes.status.<key>`). */
export type StatusKey = "submitted" | "awaiting_response" | "disputed" | "resolved" | "closed";
export function statusKey(status: string): StatusKey {
  if (OPEN_STATUSES.has(status)) return status as StatusKey;
  return status === "resolved_by_agreement" ? "resolved" : "closed";
}

/** Days and hours left before a deadline (never below zero); null without a deadline. */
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

/** Two initials of a store's or a company's name (`@chic.store` -> "CS"). */
export function initialsOf(name: string): string {
  return name
    .replace(/^@/, "")
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** Who the row is about, by name: only on my own claims, and only a store or a company. */
export function whoOf(row: Row): string {
  return (row.mine ? row.claim.target?.name : null) ?? "";
}

/* ---------------------------------------------------------------- an unfolded row */

/** One side's entries and proofs. */
export function sideCounts(entries: readonly Entry[], role: string): { n: number; p: number } {
  const own = entries.filter((e) => e.role === role);
  return { n: own.length, p: own.reduce((k, e) => k + (e.evidence?.length ?? 0), 0) };
}

export function otherRole(me: string): "claimant" | "respondent" {
  return me === "claimant" ? "respondent" : "claimant";
}

/** How much of the turn's time is gone (0..1), for the bar; null without a running clock. */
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

/** My replies used so far in the thread. */
export function turnsUsed(turn: Pick<Turn, "turns_used"> | null | undefined, me: string): number {
  return (turn?.turns_used as Record<string, number> | null | undefined)?.[me] ?? 0;
}

/** The word of an event (words `myDisputes.row.<key>`). */
export function eventKey(role: string, me: string): "event.you" | "event.mod" | "event.other" {
  if (role === me) return "event.you";
  return role === "moderator" ? "event.mod" : "event.other";
}

/** The last three entries, newest first. */
export function lastEvents<T>(entries: readonly T[], n = 3): T[] {
  return entries.slice(-n).reverse();
}

export function proofsOf(entries: readonly Entry[]): Entry["evidence"] {
  return entries.flatMap((e) => e.evidence ?? []);
}

/* ---------------------------------------------------------------- drafts, followed */

/** A draft's title, or null (the screen says "Réclamation sans titre"). */
export function draftTitle(draft: Pick<ClaimDraft, "data">): string | null {
  const title = draft.data?.title;
  return typeof title === "string" && title.trim() ? title : null;
}

/** The search on "Suivis": the case number, the store's name or the (masked) title. */
export function filterFollowed(
  list: readonly FollowedDispute[],
  q: string,
  titleOf: (d: FollowedDispute) => string,
): FollowedDispute[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [...list];
  return list.filter((d) =>
    [d.case_number, d.respondent?.name ?? "", titleOf(d)].some((s) =>
      s.toLowerCase().includes(needle),
    ),
  );
}

/* ---------------------------------------------------------------- the four numbers */

/** A tile's number: the API's counts; the drafts count follows the drafts on screen once loaded. */
export function tileCount(
  id: TileId,
  counts: ClaimCounts | null,
  drafts: readonly ClaimDraft[] | null,
): number | null {
  if (id === "drafts") return drafts ? drafts.length : (counts?.drafts ?? null);
  if (!counts) return null;
  if (id === "toAnswer") return counts.to_answer;
  return id === "open" ? counts.open : counts.finished;
}

/** The counts on the tabs. */
export function tabCounts(
  rows: readonly Row[] | null,
  counts: ClaimCounts | null,
): Record<Tab, number> {
  const list = rows ?? [];
  return {
    all: list.length,
    filed: list.filter((r) => r.mine).length,
    about: list.filter((r) => !r.mine).length,
    followed: counts?.followed ?? 0,
  };
}

/* ---------------------------------------------------------------- the list */

export type EmptyReason = "none" | "filter" | "followed";

/** One line of the phone's list (a FlatList of heads, rows, drafts and followed disputes). */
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
  | { kind: "empty"; key: string; reason: EmptyReason }
  | { kind: "loading"; key: string };

export interface ListInput {
  rows: readonly Row[] | null;
  drafts: readonly ClaimDraft[];
  followed: readonly FollowedDispute[] | null;
  tab: Tab;
  q: string;
  filter: Filter;
  /** "Terminés" unfolded (folded by default, as drawn). */
  doneOpen: boolean;
  /** The masked title of a followed dispute, for the search. */
  followedTitle: (d: FollowedDispute) => string;
}

/**
 * The website's list: À vous, En cours, Terminés, then the drafts; "Suivis" is its own list.
 * The tiles narrow it to one group (drawing), "Terminés" folds (drawing).
 */
export function buildItems(input: ListInput): ListItem[] {
  const { rows, drafts, followed, tab, q, filter, doneOpen } = input;
  if (tab === "followed") {
    if (followed === null) return [{ kind: "loading", key: "loading" }];
    const list = filterFollowed(followed, q, input.followedTitle);
    if (list.length === 0) {
      return [
        { kind: "empty", key: "empty", reason: followed.length === 0 ? "followed" : "filter" },
      ];
    }
    return list.map((d) => ({ kind: "followed", key: `f-${d.case_number}`, dispute: d }));
  }
  if (rows === null) return [{ kind: "loading", key: "loading" }];

  const shown = filterRows(rows, tab, q);
  if (filter === "all" && shown.length === 0 && drafts.length === 0) {
    return [{ kind: "empty", key: "empty", reason: "none" }];
  }
  const groups = groupRows(shown);
  const items: ListItem[] = [];
  const wanted = filter === "all" ? GROUPS : GROUPS.filter((g) => g === filter);
  for (const g of wanted) {
    const list = groups[g];
    if (list.length === 0) continue;
    const foldable = g === "done" && filter !== "done";
    const open = !foldable || doneOpen;
    items.push({ kind: "head", key: `h-${g}`, group: g, n: list.length, foldable, open });
    if (open)
      for (const row of list)
        items.push({ kind: "claim", key: `c-${row.claim.id}`, row, group: g });
  }
  if ((filter === "all" || filter === "drafts") && drafts.length > 0) {
    items.push({
      kind: "head",
      key: "h-drafts",
      group: "drafts",
      n: drafts.length,
      foldable: false,
      open: true,
    });
    for (const d of drafts) items.push({ kind: "draft", key: `d-${d.id}`, draft: d });
  }
  if (items.length === 0) items.push({ kind: "empty", key: "empty", reason: "filter" });
  return items;
}

/** The row unfolded: the reader's choice, else (nothing chosen yet) the first one that waits for me. */
export function unfoldedId(choice: string | null, items: readonly ListItem[]): string | null {
  if (choice === "none") return null;
  if (choice !== null) return choice;
  const first = items.find((i) => i.kind === "claim" && i.group === "due");
  return first && first.kind === "claim" ? first.row.claim.id : null;
}
