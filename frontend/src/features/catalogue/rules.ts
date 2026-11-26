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

export const SIZE_AXES = ["size_clothes", "size_shoes"] as const;

export function sizeAxisFor(typeCode: string | null, chosen?: string | null): string {
  if (chosen && (SIZE_AXES as readonly string[]).includes(chosen)) return chosen;
  return typeCode === "shoes" ? "size_shoes" : "size_clothes";
}

export function savedSizeAxis(axes: readonly string[]): string | null {
  return axes.find((a) => (SIZE_AXES as readonly string[]).includes(a)) ?? null;
}

export function axesFor(form: string, typeCode: string | null, size?: string | null): string[] {
  if (form === "fashion") return ["colour", sizeAxisFor(typeCode, size)];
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

export function keepChosen(cells: Cell[], axes: string[], rows: string[], cols: string[]): Cell[] {
  return cells.filter(
    (c) =>
      rows.includes(c.options[axes[0]] ?? "") &&
      (axes.length < 2 || cols.includes(c.options[axes[1]] ?? "")),
  );
}
