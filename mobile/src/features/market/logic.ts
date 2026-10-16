/**
 * The Marché's pure rules on the phone (tested in `__tests__/logic.test.ts`). The website's own pure
 * rules come synced in `web/rules.ts` (montage, price drop, understood chips, query); these are the
 * ones the website keeps inside its components (ProductWindow, MarketScreen, MarketCard, ProductPhoto),
 * written once here so the screens stay thin.
 */
import { TINTS, type TintCode } from "./data";

/** "Il y a 5 min / 3 h / 2 j", else a date: what `market.ago.*` needs (null = print the date). */
export function agoOf(at: string, now: number): { unit: "minutes" | "hours" | "days"; n: number } | null {
  const min = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  if (min < 60) return { unit: "minutes", n: Math.max(1, min) };
  if (min < 1440) return { unit: "hours", n: Math.floor(min / 60) };
  if (min < 7 * 1440) return { unit: "days", n: Math.floor(min / 1440) };
  return null;
}

/** A store's initials on its round mark ("Chic Store" -> "CS", "Zina" -> "ZI"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

/** A stable tint for a product without a photo (the website's `tintOf`). */
export function tintOf(seed: string): TintCode {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export interface VariantCell {
  options: Record<string, string>;
  in_stock: boolean;
}

/**
 * A value can be chosen when a cell with it, and with what is already chosen on the other axes, is
 * in stock (a colour in stock in M only leaves M). No variants: everything can be chosen.
 */
export function isAvailable(
  cells: readonly VariantCell[],
  chosen: Record<string, string>,
  axis: string,
  code: string,
): boolean {
  if (cells.length === 0) return true;
  return cells.some(
    (c) =>
      c.in_stock &&
      c.options[axis] === code &&
      Object.entries(chosen).every(([a, v]) => a === axis || c.options[a] === v),
  );
}

export interface PricePoint {
  price: string;
  at: string;
}

/** The price history oldest first, and whether it dropped (said in green "↓"). */
export function priceStory(history: readonly PricePoint[] | null | undefined): {
  points: PricePoint[];
  dropped: boolean;
} {
  const points = [...(history ?? [])].sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const dropped = points.length > 1 && Number(points[points.length - 1].price) < Number(points[0].price);
  return { points, dropped };
}

export interface Terms {
  preparation: { hours?: number | null };
  free_delivery: boolean;
  exchange: boolean;
  exchange_days: number;
  shop_pickup: boolean;
  own_delivery: boolean;
}

export type TermPart =
  | { key: "madeToOrder" }
  | { key: "prepared"; h: number }
  | { key: "free" }
  | { key: "exchange"; n: number }
  | { key: "pickup" }
  | { key: "own" };

/** The delivery terms line, in the website's order (`market.window.terms.<key>`). */
export function termParts(terms: Terms | null | undefined): TermPart[] {
  if (!terms) return [];
  const parts: TermPart[] = [
    terms.preparation.hours == null ? { key: "madeToOrder" } : { key: "prepared", h: terms.preparation.hours },
  ];
  if (terms.free_delivery) parts.push({ key: "free" });
  if (terms.exchange) parts.push({ key: "exchange", n: terms.exchange_days });
  if (terms.shop_pickup) parts.push({ key: "pickup" });
  if (terms.own_delivery) parts.push({ key: "own" });
  return parts;
}

/** The product's address on the website (shared and copied from the app). */
export function productUrl(webOrigin: string, id: string): string {
  return `${webOrigin.replace(/\/+$/, "")}/products/${encodeURIComponent(id)}`;
}

/** An image URL the phone can load: the API's relative paths get the API's origin. */
export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

/** How many filters of the sheet are on (the "Filtres" button shows it). */
export function activeFilters(f: { condition: string; priceMax: string; inStock: boolean }): number {
  return (f.condition ? 1 : 0) + (f.priceMax.trim() ? 1 : 0) + (f.inStock ? 1 : 0);
}

/** Only digits and one decimal point in the "Prix max" field (a phone keyboard may add more). */
export function cleanPrice(input: string): string {
  const s = input.replace(",", ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = s.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 3)}` : whole;
}

/** A `#rrggbb` token with an alpha (the website's `color-mix(... N%, transparent)`). */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}
