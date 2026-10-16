// SYNCED FROM frontend/src/features/dashboard/../catalogue/tools.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Pure helpers of the catalogue's holes (2026-10-16; tested in `__tests__/tools.test.ts`): what a
 * duplicate copies, the bulk bar's plan over the selected rows, the order of the photos, the size
 * guide table, the store's own lines, the free option's grid and the original photos' wait. The
 * server keeps every real check (completeness, the community rules).
 */
import type { Product, ProductCreate } from "./api";

/* ---- "Dupliquer" ---- */

/**
 * The body of a draft copy: the same fields, options and hashtags, never the photos, the
 * promotion, the state or the stock (every cell of the grid starts at 0). `name` is the copy's
 * name (the caller words it), cut to `nameMax`.
 */
export function copyOf(p: Product, name: string, nameMax: number): ProductCreate {
  return {
    category_code: p.category_code,
    type_code: p.type_code,
    name: name.slice(0, nameMax),
    description: p.description || null,
    price: p.price,
    condition_code: p.condition_code,
    warranty_months: p.warranty_months,
    warranty_by: (p.warranty_by as ProductCreate["warranty_by"]) ?? null,
    parcel_size_code: p.parcel_size_code,
    option_axes: p.option_axes,
    free_option: p.free_option ?? null,
    facts: p.facts.map((f) => (f.field ? { field: f.field, value: f.value } : f)),
    extra_lines: p.extra_lines,
    size_guide: p.size_guide ?? null,
    excluded_governorates: p.excluded_governorates,
    hashtags: p.hashtags,
    preparation_code: p.preparation_code,
    free_delivery: p.free_delivery,
    exchange: p.exchange,
    own_delivery: p.own_delivery,
    shop_pickup: p.shop_pickup,
  };
}

/** The copy's grid: the same cells, each at 0. */
export function emptyCells(p: Product): { options: Record<string, string>; stock: number }[] {
  return p.variants.map((v) => ({ options: v.options as Record<string, string>, stock: 0 }));
}

/* ---- the bulk bar ---- */

/** The bulk bar's actions as drawn, in order (each with its words in messages). */
export const BULK_ACTIONS = ["priceCut", "publish", "pause"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** "Prix −10 %": the cut, in percent. */
export const PRICE_CUT = 10;

/** A price cut by `pct` percent, rounded to the whole dinar as drawn (never below 1 DT). */
export function cutPrice(price: string | number, pct: number): string {
  const cut = Math.round(Number(price) * (1 - pct / 100));
  return String(Math.max(1, cut));
}

export interface RowState {
  id: string;
  status: string;
  price: string | number | null;
}

/** What one bulk action does to each selected row: `publish` (a draft or refused one), `resume`
 * (a paused one), `pause` (a published one), `price`, or nothing. */
export type RowMove = "publish" | "resume" | "pause" | "price";

export function moveFor(action: BulkAction, row: RowState): RowMove | null {
  if (action === "priceCut") return row.price ? "price" : null;
  if (action === "publish") {
    if (row.status === "draft" || row.status === "refused") return "publish";
    if (row.status === "paused") return "resume";
    return null;
  }
  return row.status === "published" ? "pause" : null;
}

/** The rows a bulk action applies to (the button is off when there is none). */
export function planOf(action: BulkAction, rows: RowState[]): { id: string; move: RowMove }[] {
  return rows.flatMap((r) => {
    const move = moveFor(action, r);
    return move ? [{ id: r.id, move }] : [];
  });
}

/* ---- the photos ---- */

/** The photo ids with `id` moved to `to` (0 = the cover). */
export function movePhoto(ids: string[], id: string, to: number): string[] {
  const rest = ids.filter((x) => x !== id);
  if (rest.length === ids.length) return ids;
  const at = Math.max(0, Math.min(to, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** A product whose condition is not "new" gets the note about photos of the item itself. */
export function isUsed(conditionCode: string | null | undefined): boolean {
  return !!conditionCode && conditionCode !== "new";
}

/* ---- the size guide ---- */

export interface Guide {
  unit?: string | null;
  columns: string[];
  rows: string[][];
}

export const GUIDE_MAX_COLUMNS = 8;
export const GUIDE_MAX_ROWS = 20;

/** A first table: the given columns (the size first), one row per size, empty measures. */
export function startGuide(columns: string[], sizes: string[], unit: string | null): Guide {
  const rows = (sizes.length ? sizes : ["S", "M", "L"]).map((s) => [
    s,
    ...columns.slice(1).map(() => ""),
  ]);
  return { unit, columns, rows };
}

/** The guide with one cell changed (`row` -1 = a column's name). */
export function setGuideCell(g: Guide, row: number, col: number, value: string): Guide {
  if (row < 0) return { ...g, columns: g.columns.map((c, i) => (i === col ? value : c)) };
  return {
    ...g,
    rows: g.rows.map((r, i) => (i === row ? r.map((c, j) => (j === col ? value : c)) : r)),
  };
}

export function addGuideRow(g: Guide): Guide {
  if (g.rows.length >= GUIDE_MAX_ROWS) return g;
  return { ...g, rows: [...g.rows, g.columns.map(() => "")] };
}

export function addGuideColumn(g: Guide, name: string): Guide {
  if (g.columns.length >= GUIDE_MAX_COLUMNS) return g;
  return { ...g, columns: [...g.columns, name], rows: g.rows.map((r) => [...r, ""]) };
}

export function dropGuideRow(g: Guide, row: number): Guide {
  return { ...g, rows: g.rows.filter((_, i) => i !== row) };
}

export function dropGuideColumn(g: Guide, col: number): Guide {
  if (col === 0 || g.columns.length <= 2) return g;
  return {
    ...g,
    columns: g.columns.filter((_, i) => i !== col),
    rows: g.rows.map((r) => r.filter((_, i) => i !== col)),
  };
}

/** The server takes a guide whose every column is named and that has a row. */
export function guideReady(g: Guide): boolean {
  return g.columns.length > 0 && g.columns.every((c) => c.trim()) && g.rows.length > 0;
}

/* ---- the store's own lines ---- */

export interface Line {
  label: string;
  value: string;
}

/** Only complete lines are sent (a line has a name and a value). */
export function completeLines(lines: Line[]): Line[] {
  return lines
    .map((l) => ({ label: l.label.trim(), value: l.value.trim() }))
    .filter((l) => l.label && l.value);
}

/* ---- the free option ---- */

export const FREE_KEY = "free";

/** The free option's grid: one cell per value (missing ones at 0), the others dropped. */
export function freeCells(
  values: string[],
  cells: { options: Record<string, string>; stock: number }[],
): { options: Record<string, string>; stock: number }[] {
  const byValue = new Map(cells.map((c) => [c.options[FREE_KEY] ?? "", c.stock]));
  return values.map((v) => ({ options: { [FREE_KEY]: v }, stock: byValue.get(v) ?? 0 }));
}

/** A value added to the free option (trimmed, once, case ignored). */
export function addValue(values: string[], raw: string, max = 30): string[] {
  const v = raw.trim().slice(0, 40);
  if (!v || values.length >= max || values.some((x) => x.toLowerCase() === v.toLowerCase()))
    return values;
  return [...values, v];
}

/* ---- original photos ---- */

/** Waits between the tries of registering a photo still processing (ms), as data. */
export const ORIGINAL_WAITS = [1500, 2500, 4000, 6000, 8000, 10000] as const;
