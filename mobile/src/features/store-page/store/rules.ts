// SYNCED FROM frontend/src/features/store-page/../store/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The store page's rules (pure, tested in `__tests__/rules.test.ts`): the showcase's block order,
 * pins, the month groups of the products timeline, and the facts' small instruments.
 */
import { BLOCKS, PINS_MAX, type Block } from "./data";

/** The owner's order, unknown codes dropped; empty = the default order. */
export function blockOrder(saved: readonly string[] | null | undefined): Block[] {
  const known = (saved ?? []).filter((b): b is Block => (BLOCKS as readonly string[]).includes(b));
  return known.length ? [...new Set(known)] : [...BLOCKS];
}

/** Moves a block up (−1) or down (+1) in the order. */
export function moveBlock(order: Block[], block: Block, by: -1 | 1): Block[] {
  const i = order.indexOf(block);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const next = [...order];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

/** Pins a product (first in line) or unpins it; never more than PINS_MAX. */
export function togglePin(pins: readonly string[], id: string): string[] {
  if (pins.includes(id)) return pins.filter((p) => p !== id);
  return [id, ...pins].slice(0, PINS_MAX);
}

/** "9 sur 10": how many buyers out of ten said "comme sur la photo". */
export function outOfTen(yes: number, answered: number): number | null {
  if (!answered) return null;
  return Math.round((yes / answered) * 10);
}

/** The 12 bars of finished orders per month, scaled to the busiest month (0..1). */
export function monthBars(byMonth: { month: string; n: number }[]): { month: string; h: number }[] {
  const max = Math.max(1, ...byMonth.map((m) => m.n));
  return byMonth.slice(-12).map((m) => ({ month: m.month, h: m.n / max }));
}

/** The reply dial: quick answers fill it (1 at once, empty after two days). */
export function replyFill(hours: number | null | undefined): number {
  if (hours == null || !Number.isFinite(hours)) return 0;
  return Math.max(0.06, Math.min(1, 1 - hours / 48));
}

/** The word under the reply dial, as drawn: within 3 h "rapide", within 8 h "dans la journée". */
export function replySpeed(hours: number | null | undefined): "fast" | "day" | "slow" | null {
  if (hours == null || !Number.isFinite(hours)) return null;
  return hours <= 3 ? "fast" : hours <= 8 ? "day" : "slow";
}

/** A name the API gives in three languages ({fr, ar, en}), or already as a string. */
export function label(v: unknown, locale: string): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const pick = o[locale] ?? o.fr ?? o.en;
    return typeof pick === "string" ? pick : "";
  }
  return "";
}
