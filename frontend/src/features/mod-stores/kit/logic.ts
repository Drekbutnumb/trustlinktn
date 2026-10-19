export interface AgeThresholds {
  warn: number;
  late: number;
}

export type AgeLevel = "fresh" | "warn" | "late";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

export function ageLevel(at: string | null | undefined, now: number, t: AgeThresholds): AgeLevel {
  if (!at) return "fresh";
  const age = now - Date.parse(at);
  if (!Number.isFinite(age)) return "fresh";
  if (age >= t.late) return "late";
  if (age >= t.warn) return "warn";
  return "fresh";
}

export const AGE_CLASS: Record<AgeLevel, string> = {
  fresh: "text-faint",
  warn: "text-warn-text",
  late: "text-red-text",
};

export { shortId } from "@/lib/ids";

export function nextAfter(ids: readonly string[], decided: string): string | null {
  const at = ids.indexOf(decided);
  if (at === -1) return ids[0] ?? null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

export function moveCursor(length: number, at: number, step: number): number {
  if (length <= 0) return -1;
  if (at < 0) return step > 0 ? 0 : length - 1;
  return Math.min(length - 1, Math.max(0, at + step));
}

export function reasonValid(text: string, limits: { min: number; max: number }): boolean {
  const n = text.trim().length;
  return n >= limits.min && n <= limits.max;
}

export function countBy<T, F extends { id: string; test: (item: T, now: number) => boolean }>(
  items: readonly T[],
  filters: readonly F[],
  now: number,
): Record<F["id"], number> {
  const out = {} as Record<F["id"], number>;
  for (const f of filters) out[f.id as F["id"]] = items.filter((i) => f.test(i, now)).length;
  return out;
}

export function matchesQuery(q: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((f) => !!f && f.toLowerCase().includes(needle));
}

export function findCode(code: string, text: string | null | undefined): [number, number][] {
  if (!code || !text) return [];
  const want = squash(code);
  if (!want) return [];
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

export function secondsLeft(loadedAt: number, expiresIn: number, now: number): number {
  return Math.max(0, Math.round(expiresIn - (now - loadedAt) / 1000));
}
