import type { IconName } from "@/components/ui";
import { moderationHref } from "@/lib/routes";

import type { StaffAppeal } from "./data";

export const LIST_FILTERS = ["recent", "appeals"] as const;
export type ListFilter = (typeof LIST_FILTERS)[number];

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

export function pushRecent(list: readonly RecentAccount[], entry: RecentAccount): RecentAccount[] {
  return [entry, ...list.filter((r) => r.id !== entry.id)].slice(0, RECENT_MAX);
}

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

export interface AppealRow {
  id: string;
  appealId: string;
  kind: string | null;
  sanctionId: string;
  at: string;
}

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

export function matchRow(row: { id: string; name?: string | null }, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return row.id.toLowerCase().includes(needle) || (row.name ?? "").toLowerCase().includes(needle);
}

export function stepIndex(current: number, delta: 1 | -1, length: number): number {
  if (length === 0) return -1;
  if (current < 0) return delta === 1 ? 0 : length - 1;
  return Math.min(length - 1, Math.max(0, current + delta));
}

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

export function actionOf(key: string): ShortcutAction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return SHORTCUTS.find((s) => s.key === k)?.action ?? null;
}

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

export function shortId(id: string): string {
  return id.slice(-8);
}

export function initialsOf(name: string | null | undefined, id: string): string {
  const base = (name ?? "").replace(/^@/, "").trim();
  if (!base) return id.slice(0, 2).toUpperCase();
  const parts = base.split(/[.\s_-]+/).filter(Boolean);
  const two = parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : base.slice(0, 2);
  return two.toUpperCase();
}
