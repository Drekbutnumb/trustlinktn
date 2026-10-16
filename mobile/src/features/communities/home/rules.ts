// SYNCED FROM frontend/src/features/communities/../home/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The home's small pure rules (tested in `__tests__/rules.test.ts`): the feed's day groups in the
 * Tunisian day, and "il y a 2 h" times.
 */

import type { Deadlines } from "./api";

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

// ---------- the communities composer ----------

/** One of her disputes in the "Litige" picker: public ones can be shared, private ones never. */
export interface DisputeChoice {
  /** The public case number (TL-2026-0143), or the claim id of a private one. */
  key: string;
  caseNumber: string | null;
  title: string;
  /** Who it is about (a store or a company); a person is never named. */
  name: string | null;
  state: "unverified" | "final_review" | "verified" | null;
  /** Her side: she filed it, or it is about her store. */
  role: "reporter" | "store";
  shareable: boolean;
}

interface ClaimIn {
  id: string;
  title: string;
  case_number?: string | null;
  public_state?: "unverified" | "final_review" | "verified" | null;
  content_hidden: boolean;
  target: { kind: string; name: string | null };
}

/**
 * The disputes she may share (drawing `compMine`): the ones she filed and the ones about her store,
 * public first. A claim about a person, a number or a buyer stays private: listed, never shareable.
 */
export function disputeChoices(
  mine: readonly ClaimIn[],
  against: readonly ClaimIn[],
): DisputeChoice[] {
  const row = (c: ClaimIn, role: DisputeChoice["role"]): DisputeChoice => {
    const shareable = Boolean(c.case_number && c.public_state && c.target.kind !== "person");
    return {
      key: c.case_number ?? c.id,
      caseNumber: c.case_number ?? null,
      title: c.content_hidden ? (c.case_number ?? "") : c.title,
      name: c.target.kind === "person" ? null : c.target.name,
      state: c.public_state ?? null,
      role,
      shareable,
    };
  };
  const seen = new Set<string>();
  const out: DisputeChoice[] = [];
  for (const d of [
    ...mine.map((c) => row(c, "reporter")),
    ...against.map((c) => row(c, "store")),
  ]) {
    if (seen.has(d.key)) continue;
    seen.add(d.key);
    out.push(d);
  }
  return out.sort((a, b) => Number(b.shareable) - Number(a.shareable));
}

/** What the composer's button still waits for (drawing `compMissing`), or null when ready. */
export function composeMissing(
  mode: "question" | "discussion" | "store" | "dispute",
  input: { title: string; body: string; picked: boolean },
  titleMin: number,
): "title" | "dispute" | "question" | null {
  if (mode === "dispute") {
    if (!input.picked) return "dispute";
    return input.body.trim() ? null : "question";
  }
  return input.title.trim().length < titleMin ? "title" : null;
}

/** How many words a title has (similar questions are asked for from a few). */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** A price as the API reads it ("12,500 DT" -> "12.500"); null when it is not a number. */
export function priceOf(input: string): string | null {
  const v = input
    .trim()
    .replace(/\s*(dt|tnd|د\.ت)\s*$/i, "")
    .replace(/\s/g, "")
    .replace(",", ".");
  return /^\d{1,9}(\.\d{1,3})?$/.test(v) ? v : null;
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

/**
 * The line under an item, in pieces: a dispute's « title »; an order's first item, its number, its
 * store. Each piece is drawn in its own isolate (a Latin name keeps its order in Arabic, and a long
 * line is cut at its last piece, never at the start of the product's name).
 */
export function subOf(
  it: Pick<
    Deadlines["days"][number]["items"][number],
    "claim_id" | "title" | "order_reference" | "side" | "kind" | "store"
  >,
): string[] {
  if (it.claim_id) return it.title ? [`« ${it.title} »`] : [];
  return [
    it.title,
    it.order_reference ? `#${it.order_reference}` : null,
    it.side === "buyer" || it.kind === "orders_to_hand_over" ? it.store?.name : null,
  ].filter((p): p is string => !!p);
}
