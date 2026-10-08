/**
 * Everything the ticket pages list, as data (adding a view, a ready reply, a shortcut or a
 * threshold is adding one item), and the small pure rules the screens use (tested in
 * __tests__/data.test.ts). Words live in messages/mod-tickets.json under the same ids.
 */
import type { IconName } from "@/components/ui";

/* ---------------------------------------------------------------- the queue */

/** The frame's parts (?part=): who has the ticket. `assigned` is the API's filter. */
export const VIEWS = [
  { id: "queue", assigned: null },
  { id: "mine", assigned: "me" },
  { id: "nobody", assigned: "none" },
] as const satisfies readonly { id: string; assigned: "me" | "none" | null }[];
export type ViewId = (typeof VIEWS)[number]["id"];

export function asView(v: string | null | undefined): ViewId {
  return VIEWS.some((x) => x.id === v) ? (v as ViewId) : "queue";
}

/**
 * The status chips around the reference's statuses: `open` (every status still open) first,
 * `all` (no filter) last. The reference's own statuses come in between, in their order.
 */
export const STATUS_EDGES = { first: "open", last: "all" } as const;

/** One page of the queue. */
export const PAGE_SIZE = 30;

/**
 * When the age of a waiting ticket turns amber: unanswered for `warnAfterHours`, or less than
 * `warnBeforeDueHours` before the answer is due. Red = the API says `overdue`.
 */
export const AGE = { warnAfterHours: 24, warnBeforeDueHours: 12 } as const;

export type Tone = "red" | "warn" | "calm" | "done";

/** The colour of each tone (tokens only). */
export const TONE_VAR: Record<Tone, string> = {
  red: "var(--red-text)",
  warn: "var(--warn-text)",
  calm: "var(--muted)",
  done: "var(--faint)",
};

const HOUR = 3_600_000;

export function toneOf(
  row: {
    overdue: boolean;
    first_answer_at: string | null;
    due_at: string;
    created_at: string;
  },
  open: boolean,
  now: number,
): Tone {
  if (!open) return "done";
  if (row.overdue) return "red";
  if (!row.first_answer_at) {
    const toDue = (Date.parse(row.due_at) - now) / HOUR;
    const age = (now - Date.parse(row.created_at)) / HOUR;
    if (toDue <= AGE.warnBeforeDueHours || age >= AGE.warnAfterHours) return "warn";
  }
  return "calm";
}

/** A count of the API's `counts` for a status chip; `all` = the sum of the listed statuses. */
export function countFor(
  counts: Partial<Record<string, number>> | null | undefined,
  code: string,
  statusCodes: readonly string[],
): number | undefined {
  if (!counts) return undefined;
  if (code === STATUS_EDGES.last) {
    let sum = 0;
    let any = false;
    for (const c of statusCodes) {
      const n = counts[c];
      if (typeof n === "number") {
        sum += n;
        any = true;
      }
    }
    return any ? sum : undefined;
  }
  const n = counts[code];
  return typeof n === "number" ? n : undefined;
}

/** Whether a status code is still open, by the reference (unknown codes count as open). */
export function isOpenStatus(
  code: string,
  statuses: readonly { code: string; open: boolean }[] | null | undefined,
): boolean {
  return statuses?.find((s) => s.code === code)?.open ?? true;
}

/** The first status of the reference that closes a ticket ("handled"), for the H key. */
export function closingStatus(
  statuses: readonly { code: string; open: boolean }[] | null | undefined,
): string | null {
  return statuses?.find((s) => !s.open)?.code ?? null;
}

/** The case to open after a decision: the next open one below, else the first open one above. */
export function nextOpenId<T extends { id: string }>(
  items: readonly T[],
  currentId: string | null,
  isOpen: (item: T) => boolean,
): string | null {
  const at = currentId ? items.findIndex((i) => i.id === currentId) : -1;
  for (let i = at + 1; i < items.length; i++) {
    if (items[i]!.id !== currentId && isOpen(items[i]!)) return items[i]!.id;
  }
  for (let i = 0; i < Math.max(at, 0); i++) {
    if (items[i]!.id !== currentId && isOpen(items[i]!)) return items[i]!.id;
  }
  return null;
}

/** J / K: the id `delta` rows away from `currentId` (clamped; the first row when none). */
export function moveCursor(
  ids: readonly string[],
  currentId: string | null,
  delta: number,
): string | null {
  if (!ids.length) return null;
  const at = currentId ? ids.indexOf(currentId) : -1;
  if (at < 0) return ids[0]!;
  return ids[Math.min(ids.length - 1, Math.max(0, at + delta))]!;
}

/** The search inside the loaded rows (the API has no text search): number, people, what. */
export function matchesQuery(
  row: {
    number: string;
    target_label: string | null;
    author: { nickname: string };
    assigned_to: { nickname: string } | null;
    subject_name: Record<string, string>;
    reason_name: Record<string, string>;
  },
  q: string,
  locale: string,
): boolean {
  const needle = q.trim().toLowerCase().replace(/^@/, "");
  if (!needle) return true;
  return [
    row.number,
    row.target_label ?? "",
    row.author.nickname,
    row.assigned_to?.nickname ?? "",
    nameIn(row.subject_name, locale),
    nameIn(row.reason_name, locale),
  ].some((v) => v.toLowerCase().includes(needle));
}

/** A lookup row's name in the page's language (French when missing). */
export function nameIn(names: Record<string, string> | null | undefined, locale: string): string {
  if (!names) return "";
  return names[locale] || names.fr || Object.values(names)[0] || "";
}

/** A staff member's roles (`role` of GET /admin/staff), worded `assignDialog.role.<code>`. */
export const STAFF_ROLES = ["moderator", "admin"] as const;

/**
 * Who a ticket can be given to, from the staff list (GET /admin/staff, already by name): not me
 * ("Prendre" does that), not who has it now, not who wrote it (the API refuses them).
 */
export function assignable<P extends { id: string }>(
  staff: readonly P[],
  skip: { meId?: string | null; assigneeId?: string | null; authorId?: string | null },
): P[] {
  const out = new Set([skip.meId, skip.assigneeId, skip.authorId].filter(Boolean));
  return staff.filter((p) => !out.has(p.id));
}

/** The short form of an id (one rule for every staff page). */
export { shortId } from "@/lib/ids";

/**
 * Notes the platform writes itself on a status step (`code` of the history step, never a
 * moderator's words), worded by this page (`systemNotes.<key>`).
 */
export const SYSTEM_NOTES: Readonly<Record<string, "firstAnswer">> = {
  first_answer: "firstAnswer",
};

/** The words key of a step's platform note, or null (a moderator's note, or a code not known). */
export function systemNoteKey(code: string | null | undefined): "firstAnswer" | null {
  return code ? (SYSTEM_NOTES[code] ?? null) : null;
}

/** Hours from `from` to `to` (one decimal), null when one is missing. */
export function hoursBetween(from: string | null, to: string | null): number | null {
  if (!from || !to) return null;
  return Math.round(((Date.parse(to) - Date.parse(from)) / HOUR) * 10) / 10;
}

/** A pasted link opens only when it is http(s); anything else stays text. */
export function safeHttp(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null;
}

/* ---------------------------------------------------------------- decisions */

/** Answer length (the API takes up to 10 000 characters). */
export const ANSWER = { min: 2, max: 10_000 } as const;
/** A written note or reason (the API wants at least 3 characters, up to 2 000). */
export const NOTE = { min: 3, max: 2_000 } as const;

/**
 * Ready replies (text in `ready.<id>.text`, with {nickname} and {number}): pick one, then edit.
 * `closes`: the usual next step is to close the ticket ("Envoyer et clore" stands out).
 */
export const READY_REPLIES = [
  { id: "received", icon: "check", closes: false },
  { id: "looking", icon: "eye", closes: false },
  { id: "needProof", icon: "picture", closes: false },
  { id: "contentRemoved", icon: "shieldCheck", closes: true },
  { id: "noBreach", icon: "list", closes: true },
  { id: "orderDispute", icon: "scale", closes: true },
  { id: "accountDone", icon: "userCheck", closes: true },
] as const satisfies readonly { id: string; icon: IconName; closes: boolean }[];
export type ReadyReplyId = (typeof READY_REPLIES)[number]["id"];

/** Ready notes for a status change (text in `statusNotes.<id>`): kept in the staff history. */
export const STATUS_NOTES = [
  "answered",
  "contentRemoved",
  "noBreach",
  "toDispute",
  "accountDone",
  "duplicate",
  "reopened",
] as const;
export type StatusNoteId = (typeof STATUS_NOTES)[number];

/** Ready reasons to remove a message of a conversation (text in `removeReasons.<id>`). */
export const REMOVE_REASONS = ["personalInfo", "insult", "labelWords", "spam"] as const;
export type RemoveReasonId = (typeof REMOVE_REASONS)[number];

/* ---------------------------------------------------------------- keyboard */

/** One key per move and per decision (shown with <Kbd>; words in `keys.<id>`). */
export const SHORTCUTS = [
  { id: "next", key: "j", scope: "list" },
  { id: "prev", key: "k", scope: "list" },
  { id: "open", key: "Enter", scope: "list" },
  { id: "search", key: "/", scope: "list" },
  { id: "reply", key: "r", scope: "case" },
  { id: "take", key: "t", scope: "case" },
  { id: "assign", key: "a", scope: "case" },
  { id: "status", key: "s", scope: "case" },
  { id: "handled", key: "h", scope: "case" },
  { id: "close", key: "Escape", scope: "case" },
] as const satisfies readonly { id: string; key: string; scope: "list" | "case" }[];
export type ShortcutId = (typeof SHORTCUTS)[number]["id"];
export type ShortcutScope = (typeof SHORTCUTS)[number]["scope"];

/** The shortcut a key press means in a scope (letters are case-insensitive), or null. */
export function shortcutFor(key: string, scope: ShortcutScope): ShortcutId | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return SHORTCUTS.find((s) => s.scope === scope && s.key === k)?.id ?? null;
}

/** The key shown for a shortcut ("Enter" as ↵, "Escape" as Esc, letters upper case). */
export function keyLabel(id: ShortcutId): string {
  const key = SHORTCUTS.find((s) => s.id === id)?.key ?? "";
  if (key === "Enter") return "↵";
  if (key === "Escape") return "Esc";
  return key.toUpperCase();
}

/* ---------------------------------------------------------------- facts */

/** What a ticket can be about (`target.type`), its icon and, when one exists, its staff page. */
export const TARGET_TYPES = [
  { type: "store", icon: "storefront", staff: null },
  { type: "user", icon: "user", staff: "users" },
  { type: "product", icon: "tag", staff: null },
  { type: "post", icon: "bubbles", staff: null },
  { type: "comment", icon: "chat", staff: null },
  { type: "pcomment", icon: "chat", staff: null },
  { type: "message", icon: "message", staff: null },
  { type: "review", icon: "star", staff: null },
  { type: "delivery_company", icon: "truck", staff: null },
] as const satisfies readonly { type: string; icon: IconName; staff: "users" | null }[];
export type TargetType = (typeof TARGET_TYPES)[number]["type"];

export function targetLook(type: string | null | undefined) {
  return TARGET_TYPES.find((x) => x.type === type) ?? null;
}

/** The parts of the facts column, in order (adding one = one id + one component). */
export const FACT_SECTIONS = [
  "author",
  "about",
  "report",
  "timing",
  "history",
  "related",
  "ids",
] as const;
export type FactSection = (typeof FACT_SECTIONS)[number];

/** Account states staff may see on a person (others show as their code). */
export const PERSON_STATUSES = ["active", "suspended", "banned", "deleted"] as const;

/** A community report's states (the content_reports check constraint); others show as their code. */
export const REPORT_STATUSES = ["open", "actioned", "dismissed"] as const;

/** The reasons of `GET /content-reports/reasons` this page words (others show the database's word
 * in the page's locale, `@/lib/lookups`, else their code). */
export const REPORT_REASONS = [
  "accusation",
  "offensive",
  "personal_info",
  "scam_ad",
  "spam",
  "other",
] as const;

/** A code worded when this page knows it, else the code itself (a new reason row still shows). */
export function wordOr<T extends string>(
  code: string,
  known: readonly T[],
  word: (k: T) => string,
): string {
  return (known as readonly string[]).includes(code) ? word(code as T) : code;
}

/** The kinds of a reported conversation. */
export const CONVERSATION_KINDS = ["order", "question"] as const;

/** API codes this page words itself (the others come from `errors.codes`). */
export const OWN_ERROR_CODES = [
  "invalid_status",
  "invalid_assignee",
  "already_removed",
  "reason_required",
  "body_invalid",
] as const;

/** How many related tickets of the loaded queue the facts column lists. */
export const RELATED_MAX = 4;
