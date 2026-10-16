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

/** The listing's query from the page state; empty values are left out. */
export function queryOf(state: Record<string, string | number | boolean | null | undefined>) {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(state)) {
    if (v === null || v === undefined || v === "" || v === false) continue;
    out[k] = v;
  }
  return out;
}
