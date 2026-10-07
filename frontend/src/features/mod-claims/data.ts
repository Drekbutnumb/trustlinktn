/**
 * Moderation › Réclamations, as data: the queues, the row badges, the list filters and sorts, the
 * age colours, the keyboard, the decisions and their ready reasons, the parts of a case. Adding one
 * is adding one item here (and its words in messages/mod-claims.json). Pure functions only: they
 * are tested in __tests__/data.test.ts.
 */
import type { IconName } from "@/components/ui";
import type { Reference } from "@/lib/api";

import type { ClaimCase, ClaimSummary, QueueItem, QueueStage } from "./api";

/* ---------------------------------------------------------------- the queues */

/** The queues of `GET /moderation/claims`, in the order a moderator works through them. */
export const STAGES: readonly QueueStage[] = [
  "submitted",
  "final_review",
  "disputed",
  "evidence_requested",
];

export const DEFAULT_STAGE: QueueStage = "submitted";

/** How many claims one queue call brings (the API's maximum): a full page shows "200+". */
export const QUEUE_LIMIT = 200;

/** The list looks for new claims this often while the page is visible. */
export const QUEUE_POLL_MS = 60_000;

export function asStage(value: string | null | undefined): QueueStage {
  return (STAGES as readonly string[]).includes(value ?? "")
    ? (value as QueueStage)
    : DEFAULT_STAGE;
}

/** A queue's count as shown on its button: the real length, "200+" when the page is full. */
export function countLabel(n: number | undefined, limit = QUEUE_LIMIT): string | undefined {
  if (n === undefined) return undefined;
  return n >= limit ? `${limit}+` : String(n);
}

/* ---------------------------------------------------------------- the age of a row */

/** After how many hours a waiting claim turns amber (warn), then red (late). */
export const AGE_THRESHOLDS_H = { warn: 24, late: 72 } as const;

export type AgeLevel = "fresh" | "warn" | "late";

export function ageLevel(
  fromIso: string,
  nowMs: number,
  thresholds: { warn: number; late: number } = AGE_THRESHOLDS_H,
): AgeLevel {
  const hours = (nowMs - Date.parse(fromIso)) / 3_600_000;
  if (!Number.isFinite(hours)) return "fresh";
  if (hours >= thresholds.late) return "late";
  if (hours >= thresholds.warn) return "warn";
  return "fresh";
}

/** The colour of an age (tokens). */
export const AGE_TONE: Record<AgeLevel, string> = {
  fresh: "text-muted",
  warn: "text-warn-text",
  late: "text-red-text",
};

/** Since when a row waits: the request date in the "more evidence" queue, else the filing date. */
export function waitingSince(item: QueueItem, stage: QueueStage): string {
  if (stage === "evidence_requested" && item.more_evidence_requested_at)
    return item.more_evidence_requested_at;
  if (stage === "final_review" && item.fast_track.fast_tracked_at)
    return item.fast_track.fast_tracked_at;
  return item.claim.created_at;
}

/* ---------------------------------------------------------------- the badges of a row */

export type BadgeTone = "neutral" | "strong" | "accent" | "green" | "warn" | "faint";

export interface BadgeDef {
  id: string;
  icon: IconName;
  tone: BadgeTone;
  /** 0 = not shown; the number goes into the words (`badges.<id>` with `{n}`). */
  count: (item: QueueItem) => number;
}

/** What the API says about a row, as badges (in this order). */
export const BADGES: readonly BadgeDef[] = [
  {
    id: "fast_track",
    icon: "sparkles",
    tone: "accent",
    count: (q) => (q.fast_track.fast_tracked_at || q.fast_track.final_review_pending ? 1 : 0),
  },
  { id: "label_words", icon: "alert", tone: "warn", count: (q) => q.label_words_found.length },
  { id: "reused", icon: "copy", tone: "warn", count: (q) => q.reused_evidence },
  { id: "ai_failed", icon: "info", tone: "warn", count: (q) => q.ai_failed_checks.length },
  { id: "unprocessed", icon: "clock", tone: "neutral", count: (q) => q.unprocessed_evidence },
  { id: "other_claims", icon: "claims", tone: "strong", count: (q) => q.other_claims_on_target },
  {
    id: "more_evidence",
    icon: "image",
    tone: "neutral",
    count: (q) => (q.more_evidence_requested_at ? 1 : 0),
  },
  { id: "assigned_me", icon: "userCheck", tone: "green", count: (q) => (q.assigned_to_me ? 1 : 0) },
  {
    id: "assigned_other",
    icon: "lock",
    tone: "faint",
    count: (q) => (q.assigned && !q.assigned_to_me ? 1 : 0),
  },
];

export function badgesOf(item: QueueItem): { def: BadgeDef; n: number }[] {
  return BADGES.map((def) => ({ def, n: def.count(item) })).filter((b) => b.n > 0);
}

/* ---------------------------------------------------------------- filters, sorts, search */

export interface FilterDef {
  id: string;
  test: (item: QueueItem) => boolean;
}

const hasBadge = (id: string) => (item: QueueItem) =>
  (BADGES.find((b) => b.id === id)?.count(item) ?? 0) > 0;

/** The list's chips (counted on the loaded queue); "all" first. */
export const FILTERS: readonly FilterDef[] = [
  { id: "all", test: () => true },
  { id: "unassigned", test: (q) => !q.assigned },
  { id: "label_words", test: hasBadge("label_words") },
  { id: "reused", test: hasBadge("reused") },
  { id: "ai_failed", test: hasBadge("ai_failed") },
  { id: "unprocessed", test: hasBadge("unprocessed") },
  { id: "other_claims", test: hasBadge("other_claims") },
  { id: "fast_track", test: hasBadge("fast_track") },
];

export function filterCounts(items: readonly QueueItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of FILTERS) out[f.id] = items.filter(f.test).length;
  return out;
}

export const SORTS = ["oldest", "newest", "evidence", "target"] as const;
export type SortId = (typeof SORTS)[number];

/** The API gives the oldest first; the other orders are applied to the loaded queue. */
export function sortItems(
  items: readonly QueueItem[],
  sort: SortId,
  stage: QueueStage,
): QueueItem[] {
  const since = (q: QueueItem) => Date.parse(waitingSince(q, stage));
  const copy = [...items];
  switch (sort) {
    case "oldest":
      return copy.sort((a, b) => since(a) - since(b));
    case "newest":
      return copy.sort((a, b) => since(b) - since(a));
    case "evidence":
      return copy.sort((a, b) => b.evidence_count - a.evidence_count || since(a) - since(b));
    case "target":
      return copy.sort(
        (a, b) => b.other_claims_on_target - a.other_claims_on_target || since(a) - since(b),
      );
  }
}

function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** The search box: title, case number, claim id, type code (accents and case ignored). */
export function matchesSearch(item: QueueItem, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const c = item.claim;
  return [c.title, c.case_number ?? "", c.id, c.type ?? "", c.platform ?? ""].some((v) =>
    fold(v).includes(q),
  );
}

/** The list as shown: search, chip filter, order. */
export function visibleItems(
  items: readonly QueueItem[],
  opts: { query: string; filter: string; sort: SortId; stage: QueueStage },
): QueueItem[] {
  const f = FILTERS.find((x) => x.id === opts.filter) ?? FILTERS[0]!;
  return sortItems(
    items.filter((q) => f.test(q) && matchesSearch(q, opts.query)),
    opts.sort,
    opts.stage,
  );
}

/** The case to open after `id` once it leaves the queue: the next one, else the one before. */
export function nextAfter(ids: readonly string[], id: string | null): string | null {
  if (!ids.length) return null;
  const at = id ? ids.indexOf(id) : -1;
  if (at === -1) return ids[0] ?? null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

/** J / K: the row below or above (stays on the ends). */
export function moveCursor(
  ids: readonly string[],
  current: string | null,
  step: 1 | -1,
): string | null {
  if (!ids.length) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at === -1) return step === 1 ? ids[0]! : ids[ids.length - 1]!;
  return ids[Math.min(ids.length - 1, Math.max(0, at + step))]!;
}

/** Ids are uuids: the first 8 characters in the lists, the whole id behind the copy button. */
export function shortId(id: string): string {
  return id.slice(0, 8);
}

/* ---------------------------------------------------------------- the decisions */

export type DecisionId =
  | "approve"
  | "request_evidence"
  | "final_confirm"
  | "pull_back"
  | "outcome"
  | "classify"
  | "publish"
  | "ai_checks"
  | "note";

export interface DecisionDef {
  id: DecisionId;
  /** The key that opens it (lower case; shown with <Kbd>). */
  key: string;
  icon: IconName;
  /** primary = the main way forward; the others are outline. */
  tone: "primary" | "outline";
  /** It takes the claim out of this queue: the next case opens after it. */
  leavesQueue: boolean;
  /** It needs a confirmation window (irreversible or seen by the parties). */
  confirm: boolean;
  /** When the API accepts it for this claim. */
  when: (c: ClaimSummary) => boolean;
}

const CLOSED = new Set(["resolved_by_agreement", "closed_by_moderation", "removed_by_moderation"]);
const PULLABLE = new Set(["submitted", "awaiting_response", "disputed", "unanswered"]);

/** A moderator outcome can be recorded while none is, or over the system's "Not answered". */
export function canRecordOutcome(c: ClaimSummary): boolean {
  if (c.status === "unanswered") return true;
  return c.outcome == null && !CLOSED.has(c.status);
}

/** The decisions of the sticky bar, in order (adding one = one item + its form in DecisionDialog). */
export const DECISIONS: readonly DecisionDef[] = [
  {
    id: "approve",
    key: "a",
    icon: "check",
    tone: "primary",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.status === "submitted" && !c.final_review_pending,
  },
  {
    id: "final_confirm",
    key: "f",
    icon: "shieldCheck",
    tone: "primary",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.final_review_pending,
  },
  {
    id: "request_evidence",
    key: "e",
    icon: "image",
    tone: "outline",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.status === "submitted" && !c.final_review_pending,
  },
  {
    id: "pull_back",
    key: "p",
    icon: "returns",
    tone: "outline",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.final_review_pending && PULLABLE.has(c.status),
  },
  {
    id: "outcome",
    key: "o",
    icon: "scale",
    tone: "outline",
    leavesQueue: true,
    confirm: true,
    when: canRecordOutcome,
  },
  {
    id: "classify",
    key: "c",
    icon: "tag",
    tone: "outline",
    leavesQueue: false,
    confirm: false,
    when: (c) => !CLOSED.has(c.status),
  },
  {
    id: "publish",
    key: "u",
    icon: "share",
    tone: "outline",
    leavesQueue: false,
    confirm: true,
    when: (c) => c.visibility !== "private",
  },
  {
    id: "ai_checks",
    key: "i",
    icon: "sparkles",
    tone: "outline",
    leavesQueue: false,
    confirm: false,
    when: () => true,
  },
  {
    id: "note",
    key: "n",
    icon: "pencil",
    tone: "outline",
    leavesQueue: false,
    confirm: false,
    when: () => true,
  },
];

export function decisionsFor(c: ClaimSummary): DecisionDef[] {
  return DECISIONS.filter((d) => d.when(c));
}

export function decisionByKey(c: ClaimSummary, key: string): DecisionDef | null {
  const k = key.toLowerCase();
  return decisionsFor(c).find((d) => d.key === k) ?? null;
}

/* ---------------------------------------------------------------- written reasons */

/** The API's limits on the written texts (openapi ModeratorOutcomeIn, FinalReviewIn, ...). */
export const TEXT_LIMITS = {
  outcome: { min: 10, max: 2000 },
  pull_back: { min: 10, max: 2000 },
  final_confirm: { min: 0, max: 2000 },
  request_evidence: { min: 10, max: 2000 },
  hide: { min: 5, max: 500 },
  note: { min: 3, max: 2000 },
  approve: { min: 0, max: 2000 },
} as const;

export type TextKind = keyof typeof TEXT_LIMITS;

export function textValid(kind: TextKind, text: string): boolean {
  const n = text.trim().length;
  const { min, max } = TEXT_LIMITS[kind];
  return n >= min && n <= max;
}

/**
 * Ready reasons: one click puts the words in the box, then the moderator edits them. Keyed by
 * the form (outcomes by their category: contested / dismissed).
 */
export const READY_REASONS: Record<string, readonly string[]> = {
  request_evidence: ["target", "payment", "order", "unreadable", "item", "dates"],
  pull_back: ["target", "edited", "unreadable", "private"],
  final_confirm: ["checked", "target_seen"],
  approve: ["target_seen", "complete"],
  contested: ["contradicting", "not_contradicting", "both_partial"],
  dismissed: ["insufficient", "manipulated", "out_of_scope", "duplicate"],
  hide: ["insults", "personal_data", "label_words", "off_topic"],
};

/** The ready reasons of a form (empty when none). */
export function readyReasonsFor(form: string): readonly string[] {
  return READY_REASONS[form] ?? [];
}

/* ---------------------------------------------------------------- reference lists */

type ClaimTypeRef = Reference["claim_types"][number];
type OutcomeRef = Reference["claim_outcomes"][number];

/** The claim types that fit who reported whom (the API refuses the others: invalid_direction). */
export function typesFor(ref: Reference | null | undefined, direction: string): ClaimTypeRef[] {
  const all = ref?.claim_types ?? [];
  return all.filter((t) => t.direction === direction || t.direction === "either");
}

/** The outcomes a moderator sets for this claim, contested first, then dismissed. */
export function moderatorOutcomes(
  ref: Reference | null | undefined,
  direction: string,
): OutcomeRef[] {
  const order = ["contested", "dismissed"];
  return (ref?.claim_outcomes ?? [])
    .filter(
      (o) => o.set_by === "moderator" && (o.applies_to === "either" || o.applies_to === direction),
    )
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
}

/** A contested outcome needs both sides' answers first (API: 409 not_answered). */
export function outcomeAllowed(o: OutcomeRef, c: ClaimSummary): boolean {
  return o.category !== "contested" || c.status === "disputed";
}

/* ---------------------------------------------------------------- the case */

/** The parts of a case, in reading order (each is a section with its anchor). */
export const CASE_PARTS = ["story", "entries", "target", "ai", "score", "notes"] as const;
export type CasePart = (typeof CASE_PARTS)[number];

export const CASE_PART_ICON: Record<CasePart, IconName> = {
  story: "clipboard",
  entries: "list",
  target: "storefront",
  ai: "sparkles",
  score: "sliders",
  notes: "pencil",
};

/** The staff notes are entries of their own type; the thread is everything else, in order. */
export function splitEntries(c: ClaimCase): {
  thread: ClaimCase["entries"];
  notes: ClaimCase["entries"];
} {
  const byDate = [...c.entries].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return {
    thread: byDate.filter((e) => e.entry_type !== "moderator_note"),
    notes: byDate.filter((e) => e.entry_type === "moderator_note"),
  };
}

/** An entry a moderator may hide: a party's visible answer (never the opening: dismiss instead). */
export function canHide(e: ClaimCase["entries"][number]): boolean {
  return e.entry_type !== "opening" && e.entry_type !== "moderator_note" && e.status === "visible";
}

/** Every evidence id of the case, in the thread's order (to number them P1, P2...). */
export function evidenceOrder(c: ClaimCase): string[] {
  return splitEntries(c).thread.flatMap((e) => e.evidence.map((ev) => ev.id));
}

/** Codes the words know (the rest is shown as the API's code, in mono). */
export const KNOWN = {
  statuses: [
    "submitted",
    "awaiting_response",
    "disputed",
    "resolved_by_agreement",
    "unanswered",
    "closed_by_moderation",
    "removed_by_moderation",
  ],
  directions: ["buyer_to_seller", "seller_to_buyer", "to_delivery"],
  visibility: ["private", "pending_public", "public"],
  publicStates: ["unverified", "final_review", "verified"],
  roles: ["claimant", "respondent", "moderator"],
  entryTypes: [
    "opening",
    "response",
    "rebuttal",
    "correction",
    "resolution_request",
    "moderator_note",
  ],
  slots: ["opening", "reply", "ajout", "review"],
  classifiedBy: ["user", "ai", "moderator"],
  targetTypes: ["profile", "phone", "carrier", "delivery_agent", "store"],
  processing: ["pending", "done", "skipped", "failed"],
  checks: [
    "target_in_evidence",
    "required_evidence",
    "evidence_not_reused",
    "reporter_in_good_standing",
    "facts_only_wording",
    "dates_consistent",
    "amount_in_evidence",
    "no_edit_signs",
    "type_confident",
  ],
  ftDecisions: [
    "fast_tracked",
    "published_unverified",
    "waiting_final_review",
    "left_for_moderator",
  ],
  engines: ["teacher", "rules"],
  sides: ["seller", "buyer", "delivery"],
} as const;

export type KnownList = keyof typeof KNOWN;

export function isKnown(list: KnownList, code: string | null | undefined): boolean {
  return !!code && (KNOWN[list] as readonly string[]).includes(code);
}

/** The score's side as the confirm route wants it. */
export function scoreSide(side: string): "seller" | "buyer" | "delivery" | null {
  return isKnown("sides", side) ? (side as "seller" | "buyer" | "delivery") : null;
}

/** Bytes as "20 Ko" / "1,4 Mo" (the unit word comes from the messages). */
export function sizeParts(bytes: number): { n: number; unit: "kb" | "mb" } {
  if (bytes >= 1_000_000) return { n: Math.round(bytes / 100_000) / 10, unit: "mb" };
  return { n: Math.max(1, Math.round(bytes / 1000)), unit: "kb" };
}

/* ---------------------------------------------------------------- the keyboard */

export interface ShortcutDef {
  id: string;
  keys: readonly string[];
}

/** The list's keys (the decisions' keys come from DECISIONS). */
export const LIST_SHORTCUTS: readonly ShortcutDef[] = [
  { id: "next", keys: ["J"] },
  { id: "prev", keys: ["K"] },
  { id: "open", keys: ["Enter"] },
  { id: "search", keys: ["/"] },
  { id: "refresh", keys: ["R"] },
  { id: "back", keys: ["Esc"] },
  { id: "help", keys: ["?"] },
];

/** A key press is a shortcut only outside text fields, without Ctrl / Alt / Meta. */
export function isShortcutTarget(e: {
  target: EventTarget | null;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): boolean {
  if (e.ctrlKey || e.altKey || e.metaKey) return false;
  const el = e.target as { tagName?: string; isContentEditable?: boolean } | null;
  if (!el) return true;
  if (el.isContentEditable) return false;
  return !["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? "");
}
