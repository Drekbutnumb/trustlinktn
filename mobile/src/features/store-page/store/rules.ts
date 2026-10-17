// SYNCED FROM frontend/src/features/store-page/../store/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The store page's rules (pure, tested in `__tests__/rules.test.ts`): the showcase's block order,
 * pins, the month groups of the products timeline, and the facts' small instruments.
 */
import {
  BLOCKS,
  LAYOUT_TABS,
  LAYOUTS,
  PINS_MAX,
  PRICE_BANDS,
  REGIONS,
  type Block,
  type Layout,
  type Tab,
} from "./data";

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

/**
 * "9 sur 10": how many buyers out of ten said "comme sur la photo". `null` while fewer than `min`
 * answered (the record's `min_answers`, a setting): a score out of ten made of one or two answers
 * says more than the facts, so the page shows the two counts instead ("1 sur 2", `rawCounts`).
 */
export function outOfTen(yes: number, answered: number, min = 1): number | null {
  if (!answered || answered < Math.max(1, min)) return null;
  return Math.round((yes / answered) * 10);
}

/** The two counts shown below the minimum ("1 sur 2"); `null` with no answer at all. */
export function rawCounts(
  yes: number,
  answered: number,
  min = 1,
): { yes: number; answered: number } | null {
  if (!answered || outOfTen(yes, answered, min) !== null) return null;
  return { yes, answered };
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

/* ---- the three page structures ---- */

/** The page's layout: the store's code, or the first one for an unknown or empty code. */
export function layoutOf(code: string | null | undefined): Layout {
  return (LAYOUTS as readonly string[]).includes(code ?? "") ? (code as Layout) : LAYOUTS[0];
}

/** The tab shown: the one picked when the layout has it, else the layout's first tab. */
export function shownTab(picked: Tab | null, layout: Layout): Tab {
  const tabs = LAYOUT_TABS[layout];
  return picked && tabs.includes(picked) ? picked : tabs[0]!;
}

/* ---- the products tab ---- */

/** The price filter of a band of the catalogue's rail (none = every price). */
export function bandQuery(key: string | null): { price_min?: number; price_max?: number } {
  const band = PRICE_BANDS.find((b) => b.key === key);
  if (!band) return {};
  return { price_min: band.min, price_max: band.max };
}

/** "Fil": the products by the month they went online (newest month first, the API's order). */
export function byMonth<T extends { published_at?: string | null }>(
  items: readonly T[],
): { month: string; items: T[] }[] {
  const out: { month: string; items: T[] }[] = [];
  for (const item of items) {
    const month = (item.published_at ?? "").slice(0, 7) || "—";
    const last = out[out.length - 1];
    if (last && last.month === month) last.items.push(item);
    else out.push({ month, items: [item] });
  }
  return out;
}

/** A remembered choice (this device only): the stored value when it is one of `allowed`. */
export function choiceOf<T extends string>(
  stored: string | null | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  return (allowed as readonly string[]).includes(stored ?? "") ? (stored as T) : fallback;
}

/* ---- the Infos tab ---- */

/** "Quand elle répond": one bar a day, Monday first; a quick answer fills it (null = no answer
 * waited that day). */
export function replyBars(
  week: readonly { day: string; hours: number | null }[] | null | undefined,
): { day: string; fill: number | null }[] {
  return (week ?? []).map((d) => ({
    day: d.day,
    fill: d.hours == null ? null : replyFill(d.hours),
  }));
}

/** "7" or "7–9": the lowest and the highest of some numbers (null when there is none). */
export function span(values: readonly (number | null | undefined)[]): string | null {
  const known = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!known.length) return null;
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

/** The delivery table: the governorates by region, served or not, with the fees and delays of
 * the served ones. A governorate the store does not list is not served. */
export function deliveryTable(
  zones: readonly { code: string; fee: number | string | null; delay_days: number | null }[],
  places: readonly { code: string; region: string }[],
): {
  region: (typeof REGIONS)[number];
  govs: { code: string; served: boolean }[];
  fee: string | null;
  days: string | null;
}[] {
  const served = new Map(zones.map((z) => [z.code, z]));
  return REGIONS.map((region) => {
    const govs = places.filter((g) => g.region === region);
    const rows = govs.map((g) => served.get(g.code)).filter((z) => z != null);
    return {
      region,
      govs: govs.map((g) => ({ code: g.code, served: served.has(g.code) })),
      fee: span(rows.map((z) => (z.fee == null ? null : Number(z.fee)))),
      days: span(rows.map((z) => z.delay_days)),
    };
  }).filter((r) => r.govs.length > 0);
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

/**
 * "Afficher le numéro" on the store page: only when the store has a business number to show on a
 * click (`has_business_phone`), not already shown without a click (`business_phone`), and never to
 * its owner. A store without a number gets no button (the call would answer `no_business_phone`).
 */
export function offersNumberOnClick(
  page: { business_phone?: unknown; has_business_phone?: unknown },
  isOwner: boolean,
): boolean {
  return !isOwner && !page.business_phone && page.has_business_phone === true;
}
