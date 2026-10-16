/**
 * The Marché's pure rules on the phone (tested in `__tests__/logic.test.ts`). The website's own pure
 * rules come synced in `web/rules.ts` (montage, price drop, understood chips, filters, compare,
 * neighbours, journey, size guide); these are the ones the website keeps inside its components
 * (ProductWindow, MarketScreen, MarketCard, Compare, SideBoxes, Report), written once here so the
 * screens stay thin.
 */
import { formatDinars, totalOf } from "@/lib/money";
import { dashboardHref, orderHref, ROUTES } from "@/lib/routes";

import type { Card, ListQuery } from "./api";
import {
  REPORT_NEEDS_NOTE,
  REPORT_NOTE,
  STORE_TODO_KINDS,
  SWIPE,
  TODO_TAB,
  type CompareRow,
  type StoreTodoKind,
} from "./data";
import type { Labels } from "./web/components/labels";
import { priceOf, type FilterState, type Sort } from "./web/rules";

/** "Il y a 5 min / 3 h / 2 j", else a date: what `market.ago.*` needs (null = print the date). */
export function agoOf(
  at: string,
  now: number,
): { unit: "minutes" | "hours" | "days"; n: number } | null {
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
  const dropped =
    points.length > 1 && Number(points[points.length - 1].price) < Number(points[0].price);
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
    terms.preparation.hours == null
      ? { key: "madeToOrder" }
      : { key: "prepared", h: terms.preparation.hours },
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

/** "En parler dans une communauté": the communities open their composer with the product joined
 * (the website's `/home?feed=community&share=<id>`; the phone has the communities as a tab). */
export function communityShareHref(productId: string): string {
  return `${ROUTES.communities}?share=${encodeURIComponent(productId)}`;
}

/** Only digits and one decimal point in a price field (a phone keyboard may add more). */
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

/* ---------------------------------------------------------------- the list's query */

/** The listing's query from the screen (the website's MarketScreen `query`): "livré chez moi" and
 * "en 48 h" only with a governorate (the API refuses them without one). */
export function listQueryOf(s: {
  sort: Sort;
  category: string;
  filters: FilterState;
  gov: string;
}): ListQuery {
  const f = s.filters;
  return {
    sort: s.sort,
    category: s.category || undefined,
    condition: f.condition || undefined,
    type: f.type || undefined,
    store_type: f.storeType || undefined,
    size: f.size || undefined,
    colour: f.colour || undefined,
    in_stock: f.inStock || undefined,
    price_min: priceOf(f.priceMin),
    price_max: priceOf(f.priceMax),
    option: f.options.length ? f.options : undefined,
    fact: f.facts.length ? f.facts : undefined,
    delivers: s.gov && (f.delivers || f.fast) ? true : undefined,
    fast: s.gov && f.fast ? true : undefined,
    governorate: s.gov || undefined,
  };
}

/** "Enregistrer la recherche" / "Me prévenir quand ça arrive": the words and the filters (a saved
 * search's governorate only counts the totals; the delivery chips are never kept). */
export function savedQueryOf(query: ListQuery, asked: string) {
  return {
    q: asked || undefined,
    category: query.category,
    price_min: query.price_min,
    price_max: query.price_max,
    governorate: query.governorate,
    condition: query.condition,
    type: query.type,
    size: query.size,
    colour: query.colour,
    store_type: query.store_type,
    in_stock: query.in_stock,
    option: query.option,
    fact: query.fact,
  };
}

/** A search can be kept with words, a category or a filter (signed in). */
export function canSaveSearch(
  signedIn: boolean,
  asked: string,
  category: string,
  nFilters: number,
): boolean {
  return signedIn && (!!asked || !!category || nFilters > 0);
}

/** A sheet line's value is picked whatever its case ("Lin" = "lin"). */
export function factPicked(facts: readonly string[], pair: string): boolean {
  const p = pair.toLowerCase();
  return facts.some((x) => x.toLowerCase() === p);
}

/* ---------------------------------------------------------------- a card */

export type MainAction = "edit" | "notify" | "soldOut" | "order";

/** The card's main action (drawing): "Modifier" the store's own product, "Me prévenir quand il
 * revient" a sold-out one (signed in), else "Commander" (the product, to choose and order). */
export function mainActionOf(
  card: { sold_out: boolean; viewer: { is_owner: boolean } },
  signedIn: boolean,
): MainAction {
  if (card.viewer.is_owner) return "edit";
  if (card.sold_out) return signedIn ? "notify" : "soldOut";
  return "order";
}

/** "Modifier" on the store's own product: its window in "Ma boutique › Produits". */
export function editHref(productId: string): string {
  return `${dashboardHref("products")}?product=${encodeURIComponent(productId)}`;
}

/* ---------------------------------------------------------------- a product */

interface PhotoMatch {
  handle?: string | null;
  url: string;
}

export type PhotoFact =
  { kind: "originalOf" | "seenEarlier"; store: string } | { kind: "shop" } | null;

/** The photo's own fact (where else it was seen: a fact, never a verdict), or the store's
 * registered originals (`market.window.gallery.fact*`). */
export function photoFactOf(
  facts:
    | { registered_original_of?: PhotoMatch | null; seen_earlier_on?: PhotoMatch | null }
    | null
    | undefined,
  originals: boolean,
): PhotoFact {
  const name = (m: PhotoMatch) => (m.handle ? `@${m.handle}` : m.url);
  if (facts?.registered_original_of)
    return { kind: "originalOf", store: name(facts.registered_original_of) };
  if (facts?.seen_earlier_on) return { kind: "seenEarlier", store: name(facts.seen_earlier_on) };
  return originals ? { kind: "shop" } : null;
}

/** A cell of the size guide in the chosen size is said in red. */
export function guideHit(cell: string, chosen: Record<string, string>): boolean {
  return Object.values(chosen).includes(cell.toLowerCase());
}

/** The next photo, round the list (the on-photo arrows). */
export function stepIndex(index: number, by: number, total: number): number {
  const n = Math.max(1, total);
  return (((index + by) % n) + n) % n;
}

/**
 * A finger moved (dx, dy) across the product: 1 = the next product, -1 = the previous one, 0 =
 * nothing (too short or not flat enough). Swiping towards the reading start goes forward, so it
 * flips in Arabic.
 */
export function swipeStep(dx: number, dy: number, rtl: boolean): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE.distance || Math.abs(dx) < SWIPE.slope * Math.abs(dy)) return 0;
  const forward = rtl ? dx > 0 : dx < 0;
  return forward ? 1 : -1;
}

/* ---------------------------------------------------------------- reports */

/** "Autre" asks for a few words before it goes. */
export function reportNeedsNote(code: string): boolean {
  return REPORT_NEEDS_NOTE.includes(code);
}

export function canSendReport(code: string, note: string): boolean {
  return !reportNeedsNote(code) || note.trim().length >= REPORT_NOTE.min;
}

/* ---------------------------------------------------------------- compare */

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** One fact of one product in the compare table (`market.compare.*` words), never a rank. */
export function compareValue(
  row: CompareRow,
  c: Card,
  ctx: { t: Translate; labels: Labels; level: (tier?: string | null) => string; locale: string },
): string {
  const { t, labels, level, locale } = ctx;
  const price = c.promo_price ?? c.price;
  switch (row) {
    case "price":
      return `${formatDinars(price, locale)} ${t("dt")}`;
    case "toCourier":
      if (!c.delivery) return t("noGov");
      if (!c.delivery.delivered) return t("notDelivered");
      return `${formatDinars(totalOf(price, c.delivery.fee) ?? price, locale)} ${t("dt")}`;
    case "delivery":
      return c.delivery?.delivered ? t("days", { n: c.delivery.delay_days ?? 0 }) : "—";
    case "store":
      return c.store.name;
    case "level":
      return level(c.store.tier) || "—";
    case "asPictured":
      return c.as_pictured?.available
        ? t("pictured", { yes: c.as_pictured.yes ?? 0, answered: c.as_pictured.answered ?? 0 })
        : t("noPictured");
    case "sizes": {
      if (c.sizes.length === 0) return t("oneSize");
      const inStock = c.sizes.filter((s) => s.in_stock).map((s) => labels.value(s.axis, s.code));
      return inStock.length ? inStock.join(" ") : t("soldOut");
    }
    case "condition":
      return labels.condition(c.condition_code);
    case "preparation": {
      const name = c.terms.preparation.name as Record<string, string>;
      return name[locale] ?? name.fr;
    }
  }
}

/* ---------------------------------------------------------------- a store's "À vous" */

export interface TodoLike {
  kind: string;
  order_id?: string | null;
  order_reference?: string | null;
  rating_id?: string | null;
  count?: number | null;
}

/** The store's own items on the Marché (orders and its store), each with where it goes. */
export function storeTodoOf<T extends TodoLike>(
  items: readonly T[],
): (T & { kind: StoreTodoKind; href: string })[] {
  return items
    .filter((x): x is T & { kind: StoreTodoKind } =>
      (STORE_TODO_KINDS as readonly string[]).includes(x.kind),
    )
    .map((x) => ({
      ...x,
      href: x.order_id ? orderHref(x.order_id) : dashboardHref(TODO_TAB[x.kind]),
    }));
}
