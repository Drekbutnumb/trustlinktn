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

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

export interface VariantCell {
  options: Record<string, string>;
  in_stock: boolean;
}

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

export function productUrl(webOrigin: string, id: string): string {
  return `${webOrigin.replace(/\/+$/, "")}/products/${encodeURIComponent(id)}`;
}

export function communityShareHref(productId: string): string {
  return `${ROUTES.communities}?share=${encodeURIComponent(productId)}`;
}

export function cleanPrice(input: string): string {
  const s = input.replace(",", ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = s.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 3)}` : whole;
}

export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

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

export function canSaveSearch(
  signedIn: boolean,
  asked: string,
  category: string,
  nFilters: number,
): boolean {
  return signedIn && (!!asked || !!category || nFilters > 0);
}

export function factPicked(facts: readonly string[], pair: string): boolean {
  const p = pair.toLowerCase();
  return facts.some((x) => x.toLowerCase() === p);
}

export type MainAction = "edit" | "notify" | "soldOut" | "order";

export function mainActionOf(
  card: { sold_out: boolean; viewer: { is_owner: boolean } },
  signedIn: boolean,
): MainAction {
  if (card.viewer.is_owner) return "edit";
  if (card.sold_out) return signedIn ? "notify" : "soldOut";
  return "order";
}

export function editHref(productId: string): string {
  return `${dashboardHref("products")}?product=${encodeURIComponent(productId)}`;
}

interface PhotoMatch {
  handle?: string | null;
  url: string;
}

export type PhotoFact =
  { kind: "originalOf" | "seenEarlier"; store: string } | { kind: "shop" } | null;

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

export function guideHit(cell: string, chosen: Record<string, string>): boolean {
  return Object.values(chosen).includes(cell.toLowerCase());
}

export function stepIndex(index: number, by: number, total: number): number {
  const n = Math.max(1, total);
  return (((index + by) % n) + n) % n;
}

export function swipeStep(dx: number, dy: number, rtl: boolean): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE.distance || Math.abs(dx) < SWIPE.slope * Math.abs(dy)) return 0;
  const forward = rtl ? dx > 0 : dx < 0;
  return forward ? 1 : -1;
}

export function reportNeedsNote(code: string): boolean {
  return REPORT_NEEDS_NOTE.includes(code);
}

export function canSendReport(code: string, note: string): boolean {
  return !reportNeedsNote(code) || note.trim().length >= REPORT_NOTE.min;
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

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

export interface TodoLike {
  kind: string;
  order_id?: string | null;
  order_reference?: string | null;
  rating_id?: string | null;
  count?: number | null;
}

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
