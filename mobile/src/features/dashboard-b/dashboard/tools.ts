// SYNCED FROM frontend/src/features/dashboard-b/../dashboard/tools.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Pure helpers of "Ma boutique" holes (2026-10-16; tested in `__tests__/tools.test.ts`): the CSV of
 * "Exporter la liste", the list "Fait aujourd'hui" kept on this device for the day, the queue's
 * keys, what "Créer ce produit" fills in, the holidays' days.
 */

/* ---- "Exporter la liste" ---- */

function cell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return /[";,\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A CSV (`;` between cells, as spreadsheets in French expect; a first line of column names). */
export function csvOf(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

/* ---- "Fait aujourd'hui" ---- */

export interface DoneRow {
  key: string;
  title: string;
  result: string;
  at: string;
}

/** The day's storage key (a Tunis day: the list starts again every morning). */
export function doneKey(now: Date): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(now);
  return `tl.today.done.${day}`;
}

/** The list read back (a broken or missing value reads as an empty list). */
export function readDone(raw: string | null): DoneRow[] {
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw) as unknown;
    return Array.isArray(rows)
      ? rows.filter(
          (r): r is DoneRow =>
            !!r && typeof r === "object" && typeof (r as DoneRow).key === "string",
        )
      : [];
  } catch {
    return [];
  }
}

/* ---- the queue's keys ---- */

/** The task the keys move to: J the next one (the first when none is chosen yet), K the previous. */
export function moveCursor(cursor: number | null, count: number, way: "next" | "prev"): number {
  if (count === 0) return 0;
  if (cursor === null) return 0;
  const at = Math.min(cursor, count - 1);
  return way === "next" ? Math.min(count - 1, at + 1) : Math.max(0, at - 1);
}

/** A key typed in a field is the field's, never the queue's. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
}

/* ---- "Créer ce produit" (Marché › La demande) ---- */

/** What an empty search proposes to the product window (`?product=new&name=&tags=`): the words as
 * the name (first letter up), the longer words as hashtags (3 at most, no digits). */
export function prefillOf(q: string): { name: string; hashtags: string[] } {
  const text = q.trim();
  const name = text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : "";
  const words = text.split(/\s+/).filter(Boolean);
  const hashtags = [
    ...new Set(
      words.map((w) => w.toLocaleLowerCase()).filter((w) => w.length >= 3 && !/\d/.test(w)),
    ),
  ].slice(0, 3);
  return { name, hashtags };
}

/* ---- "Congés prévus" ---- */

/** A Tunis day as `YYYY-MM-DD`, `plus` days after `now`. */
export function dayOf(now: Date, plus = 0): string {
  const d = new Date(now.getTime() + plus * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d);
}
