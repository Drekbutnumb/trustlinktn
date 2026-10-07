/**
 * Pure helpers shared by the moderator queues (stores, appeals): the age of what waits, the next
 * case after a decision, short ids, ready reasons, the code search in a page's text. No React, no
 * words: every label comes from the caller's messages.
 */

/** How long something may wait before its age turns amber, then red (milliseconds). */
export interface AgeThresholds {
  warn: number;
  late: number;
}

export type AgeLevel = "fresh" | "warn" | "late";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

/** The colour level of a waiting item: fresh, then warn, then late (`now` is passed for tests). */
export function ageLevel(at: string | null | undefined, now: number, t: AgeThresholds): AgeLevel {
  if (!at) return "fresh";
  const age = now - Date.parse(at);
  if (!Number.isFinite(age)) return "fresh";
  if (age >= t.late) return "late";
  if (age >= t.warn) return "warn";
  return "fresh";
}

/** The token class of each age level (text colour). */
export const AGE_CLASS: Record<AgeLevel, string> = {
  fresh: "text-faint",
  warn: "text-warn-text",
  late: "text-red-text",
};

/**
 * "01a1146f-…-4c2e9b7d5a10" -> "7d5a10…": the END of the id. The API's ids are time-ordered
 * (UUIDv7): ids made the same day share their start, only the end tells two cases apart. The copy
 * button gives the whole id.
 */
export function shortId(id: string | null | undefined, size = 8): string {
  if (!id) return "";
  return id.replace(/-/g, "").slice(-size);
}

/**
 * The case to open after one was decided: the next one in the list as it was shown, else the one
 * before, else none.
 */
export function nextAfter(ids: readonly string[], decided: string): string | null {
  const at = ids.indexOf(decided);
  if (at === -1) return ids[0] ?? null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

/** J / K: the position after a move, kept inside the list (no wrap: the end is the end). */
export function moveCursor(length: number, at: number, step: number): number {
  if (length <= 0) return -1;
  if (at < 0) return step > 0 ? 0 : length - 1;
  return Math.min(length - 1, Math.max(0, at + step));
}

/** A written reason is long enough and not too long (the API's own limits). */
export function reasonValid(text: string, limits: { min: number; max: number }): boolean {
  const n = text.trim().length;
  return n >= limits.min && n <= limits.max;
}

/** One item counted by each filter (filters are data: an id and a test). */
export function countBy<T, F extends { id: string; test: (item: T, now: number) => boolean }>(
  items: readonly T[],
  filters: readonly F[],
  now: number,
): Record<F["id"], number> {
  const out = {} as Record<F["id"], number>;
  for (const f of filters) out[f.id as F["id"]] = items.filter((i) => f.test(i, now)).length;
  return out;
}

/** The text a search box looks in: every string given, lower-cased, accents kept. */
export function matchesQuery(q: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((f) => !!f && f.toLowerCase().includes(needle));
}

/**
 * Where a verification code appears in a text, the way the backend looks for it
 * (`services/ownership.code_in_text`): only letters and digits count, in any case. Returns the
 * [start, end) ranges in the original text, for highlighting.
 */
export function findCode(code: string, text: string | null | undefined): [number, number][] {
  if (!code || !text) return [];
  const want = squash(code);
  if (!want) return [];
  // The squashed text, with where each kept character was in the original.
  const kept: number[] = [];
  let flat = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (!ALNUM.test(c)) continue;
    flat += c.toUpperCase();
    kept.push(i);
  }
  const out: [number, number][] = [];
  let from = 0;
  for (;;) {
    const at = flat.indexOf(want, from);
    if (at === -1) break;
    out.push([kept[at]!, kept[at + want.length - 1]! + 1]);
    from = at + want.length;
  }
  return out;
}

const ALNUM = /[\p{L}\p{N}]/u;

function squash(s: string): string {
  return [...s]
    .filter((c) => ALNUM.test(c))
    .join("")
    .toUpperCase();
}

/** Split a text around ranges: [text, highlighted?] parts, in order. */
export function splitRanges(
  text: string,
  ranges: readonly [number, number][],
): [string, boolean][] {
  const out: [string, boolean][] = [];
  let at = 0;
  for (const [s, e] of ranges) {
    if (s > at) out.push([text.slice(at, s), false]);
    out.push([text.slice(s, e), true]);
    at = e;
  }
  if (at < text.length) out.push([text.slice(at), false]);
  return out;
}

/** Seconds left before a short-lived link expires (never below 0). */
export function secondsLeft(loadedAt: number, expiresIn: number, now: number): number {
  return Math.max(0, Math.round(expiresIn - (now - loadedAt) / 1000));
}
