// SYNCED FROM frontend/src/features/communities/../home/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The home's small pure rules (tested in `__tests__/rules.test.ts`): the feed's day groups in the
 * Tunisian day, and "il y a 2 h" times.
 */

const TUNIS = "Africa/Tunis";

/** The Tunisian calendar day of a moment, as YYYY-MM-DD. */
export function tunisDay(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TUNIS }).format(at);
}

function daysApart(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

/** A day group of the feed: today, yesterday, this week, or an older date (YYYY-MM-DD). */
export type DayKey = "today" | "yesterday" | "week" | `date:${string}`;

export function dayKeyOf(at: string, now: Date): DayKey {
  const apart = daysApart(tunisDay(now), tunisDay(new Date(at)));
  if (apart <= 0) return "today";
  if (apart === 1) return "yesterday";
  if (apart < 7) return "week";
  return `date:${tunisDay(new Date(at))}`;
}

/** Items grouped by their day, in the feed's order (groups appear as their first item does). */
export function groupByDay<T>(
  items: readonly T[],
  atOf: (item: T) => string,
  now: Date,
): { key: DayKey; items: T[] }[] {
  const groups: { key: DayKey; items: T[] }[] = [];
  for (const item of items) {
    const key = dayKeyOf(atOf(item), now);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, items: [item] });
  }
  return groups;
}

/** "il y a 12 min" / "il y a 5 h" / "hier" / a date: a message key and its values. */
export type AgoLine =
  | { key: "now" }
  | { key: "minutes"; values: { n: number } }
  | { key: "hours"; values: { n: number } }
  | { key: "yesterday" }
  | { key: "date"; values: { date: Date } };

export function agoOf(at: string, now: Date): AgoLine {
  const minutes = Math.floor((now.getTime() - Date.parse(at)) / 60_000);
  if (minutes < 1) return { key: "now" };
  if (minutes < 60) return { key: "minutes", values: { n: minutes } };
  const key = dayKeyOf(at, now);
  if (key === "today") return { key: "hours", values: { n: Math.floor(minutes / 60) } };
  if (key === "yesterday") return { key: "yesterday" };
  return { key: "date", values: { date: new Date(at) } };
}
