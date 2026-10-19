import type { Product, ProductCreate } from "./api";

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

export function emptyCells(p: Product): { options: Record<string, string>; stock: number }[] {
  return p.variants.map((v) => ({ options: v.options as Record<string, string>, stock: 0 }));
}

export const BULK_ACTIONS = ["priceCut", "publish", "pause"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

export const PRICE_CUT = 10;

export function cutPrice(price: string | number, pct: number): string {
  const cut = Math.round(Number(price) * (1 - pct / 100));
  return String(Math.max(1, cut));
}

export interface RowState {
  id: string;
  status: string;
  price: string | number | null;
}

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

export function planOf(action: BulkAction, rows: RowState[]): { id: string; move: RowMove }[] {
  return rows.flatMap((r) => {
    const move = moveFor(action, r);
    return move ? [{ id: r.id, move }] : [];
  });
}

export function movePhoto(ids: string[], id: string, to: number): string[] {
  const rest = ids.filter((x) => x !== id);
  if (rest.length === ids.length) return ids;
  const at = Math.max(0, Math.min(to, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

export function isUsed(conditionCode: string | null | undefined): boolean {
  return !!conditionCode && conditionCode !== "new";
}

export interface Guide {
  unit?: string | null;
  columns: string[];
  rows: string[][];
}

export const GUIDE_MAX_COLUMNS = 8;
export const GUIDE_MAX_ROWS = 20;

export function startGuide(columns: string[], sizes: string[], unit: string | null): Guide {
  const rows = (sizes.length ? sizes : ["S", "M", "L"]).map((s) => [
    s,
    ...columns.slice(1).map(() => ""),
  ]);
  return { unit, columns, rows };
}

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

export function guideReady(g: Guide): boolean {
  return g.columns.length > 0 && g.columns.every((c) => c.trim()) && g.rows.length > 0;
}

export interface Line {
  label: string;
  value: string;
}

export function completeLines(lines: Line[]): Line[] {
  return lines
    .map((l) => ({ label: l.label.trim(), value: l.value.trim() }))
    .filter((l) => l.label && l.value);
}

export const FREE_KEY = "free";

export function freeCells(
  values: string[],
  cells: { options: Record<string, string>; stock: number }[],
): { options: Record<string, string>; stock: number }[] {
  const byValue = new Map(cells.map((c) => [c.options[FREE_KEY] ?? "", c.stock]));
  return values.map((v) => ({ options: { [FREE_KEY]: v }, stock: byValue.get(v) ?? 0 }));
}

export function addValue(values: string[], raw: string, max = 30): string[] {
  const v = raw.trim().slice(0, 40);
  if (!v || values.length >= max || values.some((x) => x.toLowerCase() === v.toLowerCase()))
    return values;
  return [...values, v];
}

export const ORIGINAL_WAITS = [1500, 2500, 4000, 6000, 8000, 10000] as const;
