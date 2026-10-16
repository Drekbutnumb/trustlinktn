// SYNCED FROM frontend/src/features/market/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Marché's rules (pure, tested in `__tests__/rules.test.ts`): the feed card's photo montage, the
 * price-drop line, the chips of what a search understood, and the sorts (neutral only: newest and
 * price, never "recommended").
 */

export const SORTS = ["newest", "price_asc", "price_desc", "followed"] as const;
/** Sorts that need an account ("Suivies": the stores I follow). */
export const SIGNED_IN_SORTS: readonly Sort[] = ["followed"];
export type Sort = (typeof SORTS)[number];

export interface PhotoLike {
  id: string;
  width?: number | null;
  height?: number | null;
}

/** One big photo and up to two small ones; "+n" counts the rest. The big one keeps its shape:
 * a portrait photo stays portrait (drawing: "les photos gardent leur forme"). */
export function montage<T extends PhotoLike>(
  photos: T[],
  total = photos.length,
): { big: T | null; small: T[]; more: number; portrait: boolean } {
  const big = photos[0] ?? null;
  const small = photos.slice(1, 3);
  const portrait = !!big && !!big.width && !!big.height && big.height > big.width;
  return { big, small, more: Math.max(0, total - 1 - small.length), portrait };
}

export interface PriceDrop {
  from: string;
  to: string;
  at: string;
}

/** "↓ 99 → 89 DT le 28/09": only a real drop is said. */
export function isDrop(drop: PriceDrop | null | undefined): drop is PriceDrop {
  return !!drop && Number(drop.from) > Number(drop.to);
}

export interface Understood {
  price_max?: string | number | null;
  price_min?: string | number | null;
  size?: string | null;
  colour?: string | null;
  category?: string | null;
  hashtags?: string[] | null;
}

export type UnderstoodChip =
  | { kind: "priceMax" | "priceMin"; value: string }
  | { kind: "size" | "colour" | "category"; value: string }
  | { kind: "hashtag"; value: string };

/** What the search box understood, as removable chips (in the drawing's order). */
export function chipsOf(u: Understood | null | undefined): UnderstoodChip[] {
  if (!u) return [];
  const chips: UnderstoodChip[] = [];
  if (u.price_max !== null && u.price_max !== undefined && u.price_max !== "")
    chips.push({ kind: "priceMax", value: String(u.price_max) });
  if (u.price_min !== null && u.price_min !== undefined && u.price_min !== "")
    chips.push({ kind: "priceMin", value: String(u.price_min) });
  if (u.size) chips.push({ kind: "size", value: u.size });
  if (u.colour) chips.push({ kind: "colour", value: u.colour });
  if (u.category) chips.push({ kind: "category", value: u.category });
  for (const h of u.hashtags ?? []) chips.push({ kind: "hashtag", value: h });
  return chips;
}

/* ---- "Reçu comme sur la photo": ten squares ---- */

export const AS_PICTURED_SQUARES = 10;

export interface AsPicturedLike {
  available?: boolean;
  yes?: number | null;
  answered?: number | null;
}

/** How many of the ten squares are green; null while there are not enough answers. */
export function picturedSquares(a: AsPicturedLike | null | undefined): number | null {
  if (!a?.available || !a.answered) return null;
  const yes = Math.max(0, Math.min(a.yes ?? 0, a.answered));
  return Math.round((yes / a.answered) * AS_PICTURED_SQUARES);
}

/* ---- "Comparer": up to three products, nothing ranked ---- */

export const COMPARE_MAX = 3;

/** Adds or takes off a product; `full` when a fourth one was refused. */
export function toggleCompare(ids: string[], id: string): { ids: string[]; full: boolean } {
  if (ids.includes(id)) return { ids: ids.filter((x) => x !== id), full: false };
  if (ids.length >= COMPARE_MAX) return { ids, full: true };
  return { ids: [...ids, id], full: false };
}

/* ---- the product window walks the shown list (← →) ---- */

export function neighbours(
  ids: readonly string[],
  id: string,
): { prev: string | null; next: string | null; pos: number; total: number } {
  const at = ids.indexOf(id);
  if (at < 0) return { prev: null, next: null, pos: 0, total: ids.length };
  return {
    prev: at > 0 ? ids[at - 1] : null,
    next: at < ids.length - 1 ? ids[at + 1] : null,
    pos: at + 1,
    total: ids.length,
  };
}

/* ---- "Votre commande": the parcel as four steps ---- */

export const JOURNEY = ["placed", "confirmed", "shipped", "home"] as const;
export type JourneyStep = (typeof JOURNEY)[number];

/** How many of the four steps are done (the current one included). */
export function journeyDone(status: string, delivered: boolean): number {
  if (delivered || status === "delivered") return 4;
  if (status === "shipped") return 3;
  if (status === "confirmed") return 2;
  return 1;
}

/* ---- the filter panel ---- */

export interface FilterState {
  condition: string;
  size: string;
  colour: string;
  type: string;
  storeType: string;
  priceMin: string;
  priceMax: string;
  inStock: boolean;
  /** `axis:value` */
  options: string[];
  /** `field:value` */
  facts: string[];
  delivers: boolean;
  fast: boolean;
}

export const NO_FILTERS: FilterState = {
  condition: "",
  size: "",
  colour: "",
  type: "",
  storeType: "",
  priceMin: "",
  priceMax: "",
  inStock: false,
  options: [],
  facts: [],
  delivers: false,
  fast: false,
};

export type ActiveChip =
  | {
      kind: "condition" | "size" | "colour" | "type" | "storeType" | "priceMin" | "priceMax";
      value: string;
    }
  | { kind: "option" | "fact"; value: string; code: string; label: string }
  | { kind: "inStock" | "delivers" | "fast"; value: "" };

/** What filters the list right now, as removable chips (in the panel's order). */
export function activeChips(f: FilterState): ActiveChip[] {
  const out: ActiveChip[] = [];
  for (const kind of ["condition", "type", "storeType", "size", "colour"] as const) {
    if (f[kind]) out.push({ kind, value: f[kind] });
  }
  for (const [kind, list] of [
    ["option", f.options],
    ["fact", f.facts],
  ] as const) {
    for (const pair of list) {
      const at = pair.indexOf(":");
      if (at > 0)
        out.push({ kind, value: pair, code: pair.slice(0, at), label: pair.slice(at + 1) });
    }
  }
  if (f.priceMin) out.push({ kind: "priceMin", value: f.priceMin });
  if (f.priceMax) out.push({ kind: "priceMax", value: f.priceMax });
  if (f.inStock) out.push({ kind: "inStock", value: "" });
  if (f.fast) out.push({ kind: "fast", value: "" });
  else if (f.delivers) out.push({ kind: "delivers", value: "" });
  return out;
}

/** The filters without one chip. */
export function withoutChip(f: FilterState, chip: ActiveChip): FilterState {
  switch (chip.kind) {
    case "option":
      return { ...f, options: f.options.filter((x) => x !== chip.value) };
    case "fact":
      return { ...f, facts: f.facts.filter((x) => x !== chip.value) };
    case "inStock":
      return { ...f, inStock: false };
    case "delivers":
      return { ...f, delivers: false, fast: false };
    case "fast":
      return { ...f, fast: false };
    default:
      return { ...f, [chip.kind]: "" };
  }
}

/** One value per option axis or sheet line: choosing another value of the same code replaces it,
 * the same one again takes it off. */
export function togglePair(list: string[], code: string, value: string): string[] {
  const pair = `${code}:${value}`;
  const others = list.filter((x) => !x.startsWith(`${code}:`));
  return list.includes(pair) ? others : [...others, pair];
}

/** A price typed in the panel, as a number for the API (empty or not a number = none). */
export function priceOf(raw: string): number | undefined {
  const n = Number(raw.replace(",", "."));
  return raw.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
}

/* ---- the size guide a store wrote (`size_guide`: unit, columns, rows) ---- */

export interface SizeGuide {
  unit: string | null;
  columns: string[];
  rows: string[][];
}

export function sizeGuideOf(raw: unknown): SizeGuide | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as { unit?: unknown; columns?: unknown; rows?: unknown };
  const columns = Array.isArray(g.columns) ? g.columns.map(String) : [];
  const rows = Array.isArray(g.rows)
    ? g.rows.filter(Array.isArray).map((r: unknown[]) => r.map((c) => String(c ?? "")))
    : [];
  if (columns.length === 0 || rows.length === 0) return null;
  return { unit: typeof g.unit === "string" && g.unit ? g.unit : null, columns, rows };
}

/** The listing's query from the page state; empty values are left out. */
export function queryOf(state: Record<string, string | number | boolean | null | undefined>) {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(state)) {
    if (v === null || v === undefined || v === "" || v === false) continue;
    out[k] = v;
  }
  return out;
}
