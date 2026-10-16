// SYNCED FROM frontend/src/features/dashboard/../catalogue/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The product window's rules (pure, tested in `__tests__/rules.test.ts`): its eight steps and when
 * each is done (drawing dashboard-desktop, product window), which two axes make the stock grid for a
 * form, and the grid itself. The server keeps the real completeness and what is missing; these only
 * tick the steps on the left.
 */

export const STEPS = [
  "photos",
  "base",
  "variants",
  "price",
  "desc",
  "tags",
  "delivery",
  "publish",
] as const;
export type Step = (typeof STEPS)[number];

export const DESC_MIN = 30;
export const TAGS_MIN = 2;

export interface Cell {
  options: Record<string, string>;
  stock: number;
}

export interface EditorState {
  photos: number;
  name: string;
  typeCode: string | null;
  axes: string[];
  cells: Cell[];
  price: string;
  description: string;
  hashtags: string[];
}

/** A step is ticked on the left when it holds what the drawing asks for. */
export function stepDone(step: Step, s: EditorState): boolean {
  switch (step) {
    case "photos":
      return s.photos > 0;
    case "base":
      return s.name.trim().length > 2 && !!s.typeCode;
    case "variants":
      return totalStock(s.cells) > 0;
    case "price":
      return Number(s.price) > 0;
    case "desc":
      return s.description.trim().length >= DESC_MIN;
    case "tags":
      return s.hashtags.length >= TAGS_MIN;
    case "delivery":
    case "publish":
      return true;
  }
}

/** The two axes of the grid for a form: fashion colours × sizes (shoes: shoe sizes), electronics
 * colours × storage, furniture finish × format; a general product uses its free option only. */
export function axesFor(form: string, typeCode: string | null): string[] {
  if (form === "fashion") return ["colour", typeCode === "shoes" ? "size_shoes" : "size_clothes"];
  if (form === "electronics") return ["colour", "storage"];
  if (form === "furniture") return ["finish", "format"];
  return [];
}

export function totalStock(cells: Cell[]): number {
  return cells.reduce((sum, c) => sum + Math.max(0, c.stock), 0);
}

export function keyOf(options: Record<string, string>, axes: string[]): string {
  return axes.map((a) => options[a] ?? "").join("|");
}

/** The grid: one row per value of the first axis, one column per value of the second (or one
 * column when there is a single axis). Missing cells read as 0. */
export function gridOf(
  axes: string[],
  rows: string[],
  cols: string[],
  cells: Cell[],
): { row: string; cols: { col: string; stock: number }[] }[] {
  const byKey = new Map(cells.map((c) => [keyOf(c.options, axes), c.stock]));
  const columns = axes.length > 1 ? cols : [""];
  return rows.map((row) => ({
    row,
    cols: columns.map((col) => ({
      col,
      stock:
        byKey.get(
          keyOf(axes.length > 1 ? { [axes[0]]: row, [axes[1]]: col } : { [axes[0]]: row }, axes),
        ) ?? 0,
    })),
  }));
}

/** Set one cell's stock, keeping the others (the grid sent to `PUT …/variants`). */
export function setCell(
  cells: Cell[],
  axes: string[],
  options: Record<string, string>,
  stock: number,
): Cell[] {
  const key = keyOf(options, axes);
  const next = cells.filter((c) => keyOf(c.options, axes) !== key);
  return [...next, { options, stock: Math.max(0, Math.floor(stock)) }];
}

/** Only the chosen rows and columns are kept (a colour taken out removes its cells). */
export function keepChosen(cells: Cell[], axes: string[], rows: string[], cols: string[]): Cell[] {
  return cells.filter(
    (c) =>
      rows.includes(c.options[axes[0]] ?? "") &&
      (axes.length < 2 || cols.includes(c.options[axes[1]] ?? "")),
  );
}
