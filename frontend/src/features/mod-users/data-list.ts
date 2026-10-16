/**
 * Moderation › Comptes, the list side as data: the left column (recent accounts kept in this
 * browser, accounts with a sanction appeal waiting), J / K, the keys of the page, the ids. Re-exported
 * by data.ts; pure functions only (tested in __tests__/data.test.ts).
 */
import type { IconName } from "@/components/ui";
import { moderationHref } from "@/lib/routes";

import type { StaffAppeal } from "./data";

/* ---------------------------------------------------------------- the list on the left */

/** The lists of the left column; `appeals` = sanction appeals in the staff queue. */
export const LIST_FILTERS = ["recent", "appeals"] as const;
export type ListFilter = (typeof LIST_FILTERS)[number];

/** An account opened recently by this moderator (kept in this browser only). */
export interface RecentAccount {
  id: string;
  name: string | null;
  role: string;
  status: string;
  at: number;
}

export const RECENT_MAX = 12;

export function recentKey(viewerId: string): string {
  return `tl.mod.recentAccounts.${viewerId}`;
}

/** Newest first, one row per account, at most RECENT_MAX. */
export function pushRecent(list: readonly RecentAccount[], entry: RecentAccount): RecentAccount[] {
  return [entry, ...list.filter((r) => r.id !== entry.id)].slice(0, RECENT_MAX);
}

/** What localStorage holds, checked row by row (another version, or hand edits, are dropped). */
export function parseRecent(raw: string | null): RecentAccount[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (r): r is RecentAccount =>
          !!r &&
          typeof r === "object" &&
          typeof (r as RecentAccount).id === "string" &&
          isUuid((r as RecentAccount).id) &&
          typeof (r as RecentAccount).at === "number" &&
          typeof (r as RecentAccount).role === "string" &&
          typeof (r as RecentAccount).status === "string",
      )
      .map((r) => ({
        id: r.id,
        name: typeof r.name === "string" ? r.name : null,
        role: r.role,
        status: r.status,
        at: r.at,
      }))
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

/** One account with a sanction appeal waiting (from `GET /moderation/appeals`). */
export interface AppealRow {
  id: string;
  appealId: string;
  kind: string | null;
  sanctionId: string;
  at: string;
}

/** The sanction appeals of the queue, one row per appellant, oldest waiting first. */
export function appealRows(appeals: readonly StaffAppeal[]): AppealRow[] {
  const rows = appeals
    .filter((a) => a.target_type === "sanction" && a.status === "open")
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const seen = new Set<string>();
  const out: AppealRow[] = [];
  for (const a of rows) {
    if (seen.has(a.appellant_id)) continue;
    seen.add(a.appellant_id);
    out.push({
      id: a.appellant_id,
      appealId: a.id,
      kind: typeof a.context.kind === "string" ? a.context.kind : null,
      sanctionId: a.target_id,
      at: a.created_at,
    });
  }
  return out;
}

/** The open appeal of each sanction of this account (sanction id -> appeal id). */
export function appealsBySanction(
  appeals: readonly StaffAppeal[],
  userId: string,
): Record<string, string> {
  return Object.fromEntries(
    appeals
      .filter(
        (a) => a.target_type === "sanction" && a.status === "open" && a.appellant_id === userId,
      )
      .map((a) => [a.target_id, a.id]),
  );
}

/** Rows whose name or id holds the search (case-insensitive). */
export function matchRow(row: { id: string; name?: string | null }, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return row.id.toLowerCase().includes(needle) || (row.name ?? "").toLowerCase().includes(needle);
}

/** J / K: the next index, kept inside the list (-1 = nothing chosen yet). */
export function stepIndex(current: number, delta: 1 | -1, length: number): number {
  if (length === 0) return -1;
  if (current < 0) return delta === 1 ? 0 : length - 1;
  return Math.min(length - 1, Math.max(0, current + delta));
}

/* ---------------------------------------------------------------- shortcuts, links, ids */

/**
 * One key per action, shown with <Kbd> next to its button; `adminOnly` keys do nothing for a
 * moderator. R (refresh) and ? (this list) are the toolbar's, on every moderator page.
 */
export const SHORTCUTS = [
  { key: "j", action: "next", adminOnly: false },
  { key: "k", action: "prev", adminOnly: false },
  { key: "Enter", action: "open", adminOnly: false },
  { key: "/", action: "search", adminOnly: false },
  { key: "s", action: "sanction", adminOnly: false },
  { key: "l", action: "lift", adminOnly: false },
  { key: "f", action: "freePhone", adminOnly: false },
  { key: "c", action: "copy", adminOnly: false },
  { key: "m", action: "role", adminOnly: true },
  { key: "p", action: "reveal", adminOnly: true },
  { key: "o", action: "signOut", adminOnly: true },
] as const;

export type ShortcutAction = (typeof SHORTCUTS)[number]["action"];

export function keyOf(action: ShortcutAction): string {
  return SHORTCUTS.find((s) => s.action === action)!.key;
}

/** The action of a pressed key (letters in any case), or null. */
export function actionOf(key: string): ShortcutAction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return SHORTCUTS.find((s) => s.key === k)?.action ?? null;
}

/** The moderator sections that lead to an account (shown in the page's "?" popover). */
export const ENTRY_POINTS = [
  { section: "claims", icon: "claims" },
  { section: "appeals", icon: "scale" },
  { section: "tickets", icon: "flag" },
  { section: "community", icon: "bubbles" },
] as const satisfies readonly {
  section: Parameters<typeof moderationHref>[0];
  icon: IconName;
}[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(text: string): boolean {
  return UUID.test(text.trim());
}

/** The last block of an id, enough to tell two apart on screen (ids are UUIDv7: their first block is
 * the time, the same for accounts made the same minute; the copy button gives it whole). */
export function shortId(id: string): string {
  return id.slice(-8);
}

/** Two letters for the avatar (the nickname's first letters, or the id's). */
export function initialsOf(name: string | null | undefined, id: string): string {
  const base = (name ?? "").replace(/^@/, "").trim();
  if (!base) return id.slice(0, 2).toUpperCase();
  const parts = base.split(/[.\s_-]+/).filter(Boolean);
  const two = parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : base.slice(0, 2);
  return two.toUpperCase();
}
