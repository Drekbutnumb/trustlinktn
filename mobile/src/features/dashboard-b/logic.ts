/**
 * "Ma boutique" › Messages, Livraison, Réputation, Analyse (+ Audience), Marché (+ Veille),
 * Réglages on the phone: the pure figures behind the website's screens
 * (frontend/src/features/dashboard/components/*), kept apart so they are tested. The words are
 * put on them in the components, with the website's namespaces.
 */
import type { ThemeColors } from "@/theme";

import type { Analysis, Board, MarketBoard, Reputation } from "./dashboard/api";
import { DASH_TABS, TINT_VAR, type DashTabId } from "./shell/dashboard/data";

/* ---------------------------------------------------------------- shared */

/** A name in three languages ({fr, ar, en}) or a plain string, in the reader's language. */
export function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}

/** A masked public title ({text, masks}) or a plain string. */
export function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  const o = (v ?? {}) as { text?: unknown };
  return typeof o.text === "string" ? o.text : "";
}

/** "var(--step-blue)" -> "stepBlue" (the synced token names). */
export function tokenOfVar(cssVar: string): keyof ThemeColors {
  const name = cssVar.replace(/^var\(--/, "").replace(/\)$/, "");
  return name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

/** The colour of a tab's group (today red; selling amber; understanding blue; running mint). */
export function tintOf(tab: DashTabId): keyof ThemeColors {
  const tint = DASH_TABS.find((x) => x.id === tab)?.tint ?? "red";
  return tokenOfVar(TINT_VAR[tint]);
}

/** An image URL the phone can load: the API's relative paths get the API's origin. */
export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

/** A `#rrggbb` token with an alpha (the website's `color-mix(... N%, transparent)`). */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** Two letters of a name ("Chic Store" -> "CS", "ColisExpress" -> "CO"). */
export function initials(name: string, words = false): string {
  if (!words) return name.slice(0, 2).toUpperCase();
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** part / all in whole percent (0 when nothing to count). */
export function pct(part: number, all: number): number {
  return all ? Math.round((part / all) * 100) : 0;
}

/* ---------------------------------------------------------------- Livraison */

/** The carriers this store uses come first (its parcels went through them these 90 days). */
export function sortCarriers<T extends { code: string }>(
  rows: readonly T[],
  board: Board | null,
): T[] {
  const mine = new Set((board?.carriers ?? []).map((c) => c.code));
  return [...rows].sort((a, b) => Number(mine.has(b.code)) - Number(mine.has(a.code)));
}

export interface CarrierStats {
  enough_data: boolean;
  avg_days_to_deliver?: number | null;
  returned: number;
  refused: number;
  orders: number;
  delivered_rate?: number | null;
}

/** The three public lines of a carrier card (delay, came back or refused, delivered first time). */
export function carrierLines(
  s: CarrierStats,
): { key: "delay" | "returned" | "delivered"; n: number; bar: number }[] {
  if (!s.enough_data) return [];
  const days = s.avg_days_to_deliver ?? 0;
  const back = pct(s.returned + s.refused, s.orders);
  const first = Math.round((s.delivered_rate ?? 0) * 100);
  return [
    { key: "delay", n: days, bar: Math.min(100, (days / 7) * 100) },
    { key: "returned", n: back, bar: back },
    { key: "delivered", n: first, bar: first },
  ];
}

/** The zones a store serves (a zone switched off is not listed). */
export function servedZones<Z extends { served?: boolean | null }>(
  zones: readonly Z[] | null | undefined,
): Z[] {
  return (zones ?? []).filter((z) => z.served !== false);
}

/** A parcel on the way this long is shown in red (the website: amber; one accent on the phone). */
export const TRANSIT_SLOW_DAYS = 5;

/* ---------------------------------------------------------------- Réputation */

export type MonthState = "open" | "clear" | "quiet";

/** A month of the strip: a dispute still open, a month with activity and none open, or quiet. */
export function monthState(m: Reputation["months"][number]): MonthState {
  if (m.disputes_opened > m.disputes_resolved) return "open";
  return m.orders_finished || m.disputes_resolved ? "clear" : "quiet";
}

export const MONTH_TONE: Record<MonthState, keyof ThemeColors> = {
  // one accent on the phone: red while a dispute waits, the calm months neutral
  open: "redText",
  clear: "muted",
  quiet: "line",
};

/** The public tier's code (the API gives it as a code or as `{code}`). */
export function tierCodeOf(raw: unknown): string | null {
  if (typeof raw === "string") return raw;
  const code = (raw as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

export interface PublicFacts {
  orders?: { finished_total: number };
  as_pictured?: { yes: number; answered: number };
  reply_hours?: number | null;
  delivery_days_median?: number | null;
  ratings?: { average: number | null; count: number };
  disputes?: { public: number; answered: number; resolved: number };
}

/** The public disputes: all, resolved with the buyer, still open. */
export function disputeCounts(f: PublicFacts): { all: number; resolved: number; open: number } {
  const d = f.disputes ?? { public: 0, answered: 0, resolved: 0 };
  return { all: d.public, resolved: d.resolved, open: Math.max(0, d.public - d.resolved) };
}

/* ---------------------------------------------------------------- Réglages */

/** "Vos pages": one line per page, the newest challenge of each page counts (the API lists newest first). */
export function onePerPage<P extends { store: { url: string } }>(pages: readonly P[]): P[] {
  const seen = new Set<string>();
  return pages.filter((p) => {
    if (seen.has(p.store.url)) return false;
    seen.add(p.store.url);
    return true;
  });
}

/** A governorate added to or taken out of "appeler avant d'expédier vers…". */
export function toggleCode(codes: readonly string[], code: string): string[] {
  return codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code];
}

/* ---------------------------------------------------------------- Analyse */

export const QUESTIONS = ["loss", "sells", "pictured", "carrier"] as const;
export type Question = (typeof QUESTIONS)[number];

/** The figures of the "Commandes par jour" card and of the four tiles. */
export function analysisFigures(a: Analysis, compare: boolean) {
  const total = a.per_day.reduce((n, d) => n + d.orders, 0);
  const before = a.per_day.reduce((n, d) => n + d.previous, 0);
  const most = Math.max(
    1,
    ...a.per_day.map((d) => (compare ? Math.max(d.orders, d.previous) : d.orders)),
  );
  const mostHour = Math.max(1, ...a.hours.map((h) => h.orders));
  const peak = a.hours.reduce((b, h) => (h.orders > b.orders ? h : b), { hour: 0, orders: 0 });
  const sold = a.sells.reduce((n, s) => n + s.orders, 0);
  const seen = a.sells.reduce((n, s) => n + (s.views ?? 0), 0);
  const parcels = a.carriers.reduce((n, c) => n + c.parcels, 0);
  const timed = a.carriers.filter((c) => c.days_median != null);
  const avgDays = timed.length
    ? Math.round((timed.reduce((n, c) => n + (c.days_median ?? 0), 0) / timed.length) * 10) / 10
    : null;
  const picAll = a.pictured.yes + a.pictured.no;
  return {
    total,
    before,
    diff: total - before,
    most,
    mostHour,
    peak,
    /** views that became orders, in % with one decimal (null: no view yet) */
    convert: seen ? Math.round((sold / seen) * 1000) / 10 : null,
    parcels,
    avgDays,
    picAll,
  };
}

/** One row of an answer's bars: the label, the bar (0-100) and its value; `note` in bold. */
export interface BarRow {
  k: string;
  bar: number;
  /** what the value says, filled with words by the screen */
  v: { key: string; values?: Record<string, string | number> } | string;
  note?: { key: string; values?: Record<string, string | number> };
}

/** "Où est-ce que je perds de l'argent ?": the governorates where parcels come back, the reasons. */
export function lossAnswer(a: Analysis, locale: string) {
  const govs = a.losses.by_governorate.filter((g) => g.sent > 0);
  const worstRate = Math.max(0.0001, ...govs.map((g) => g.returned / g.sent));
  const oneIn = (g: { sent: number; returned: number }) => Math.round(g.sent / g.returned);
  const bad = (g: { sent: number; returned: number }) =>
    g.returned > 0 && g.returned / g.sent > 0.25;
  const worst = govs.filter(bad).sort((x, y) => y.returned / y.sent - x.returned / x.sent)[0];
  const mostReason = Math.max(1, ...a.losses.reasons.map((r) => r.n));
  const byGov: BarRow[] = govs.map((g) => ({
    k: nameOf(g.name, locale),
    v: { key: "outOf", values: { n: g.returned, all: g.sent } },
    bar: (g.returned / g.sent / worstRate) * 100,
    note: bad(g) ? { key: "oneIn", values: { n: oneIn(g) } } : undefined,
  }));
  const reasons = a.losses.reasons.map((r) => ({
    code: r.code,
    n: r.n,
    bar: (r.n / mostReason) * 100,
  }));
  const dots = Math.min(120, a.losses.sent);
  return {
    byGov,
    reasons,
    ruleOn: (a.losses.call_rule_on ?? []).length > 0,
    worst: worst ? { name: nameOf(worst.name, locale), n: oneIn(worst) } : null,
    /** one dot per parcel sent (at most 120), the ones that came back last */
    dots,
    backDots: Math.min(dots, a.losses.returned),
  };
}

/** "Qu'est-ce qui se vend ?": the best seller, views → orders (best rate first), the saves. */
export function sellsAnswer(a: Analysis) {
  const best = [...a.sells].sort((x, y) => y.orders - x.orders)[0];
  const rate = (s: Analysis["sells"][number]) => (s.views ? s.orders / s.views : 0);
  const bestRate = Math.max(0.0001, ...a.sells.map(rate));
  const mostSaves = Math.max(1, ...a.sells.map((s) => s.saves));
  const views: BarRow[] = [...a.sells]
    .sort((x, y) => rate(y) - rate(x))
    .slice(0, 8)
    .map((s): BarRow => ({
      k: s.name,
      v: s.under_five
        ? { key: "sellsFew", values: { orders: s.orders } }
        : { key: "sellsLine", values: { views: s.views ?? 0, orders: s.orders } },
      bar: (rate(s) / bestRate) * 100,
      note: (s.views ?? 0) > 300 && rate(s) < 0.02 ? { key: "manyViews" } : undefined,
    }));
  const saves: BarRow[] = a.sells.slice(0, 8).map((s) => ({
    k: s.name,
    v: { key: "savesLine", values: { n: s.saves } },
    bar: (s.saves / mostSaves) * 100,
  }));
  return { best: best && best.orders ? best.name : null, views, saves };
}

/** "Est-ce comme sur la photo ?": per product, the share of "yes". */
export function picturedAnswer(a: Analysis): BarRow[] {
  return a.pictured.products
    .filter((p) => p.yes + p.no > 0)
    .map((p) => ({
      k: p.name,
      v: { key: "outOf", values: { n: p.yes, all: p.yes + p.no } },
      bar: (p.yes / (p.yes + p.no)) * 100,
      note: p.no ? { key: "notPictured", values: { n: p.no } } : undefined,
    }));
}

/** "Mon livreur est-il fiable ?": per carrier, its parcels, the share that came back, the delay. */
export function carrierAnswer(a: Analysis) {
  return a.carriers.map((c) => ({
    name: c.name,
    parcels: c.parcels,
    returnedPct: c.parcels ? Math.round((c.returned / c.parcels) * 100) : null,
    returnedBar: c.parcels ? (c.returned / c.parcels) * 100 : 0,
    days: c.days_median,
    daysBar: c.days_median != null ? Math.min(100, (c.days_median / 5) * 100) : 0,
  }));
}

/** A bar never vanishes (3 % at least) nor overflows. */
export function barWidth(v: number): number {
  return Math.max(3, Math.min(100, v));
}

/* ---------------------------------------------------------------- Marché */

type PriceItem = MarketBoard["prices"][number];

/** The product shown under "Les prix": the picked one, else the first with close products. */
export function pickPriceItem(
  items: readonly PriceItem[],
  pick: string | null,
): PriceItem | undefined {
  return items.find((x) => x.product_id === pick) ?? items.find((x) => x.close.length) ?? items[0];
}

/** Where my price sits among the close products of other stores (public prices only). */
export function pricePosition(p: PriceItem) {
  const mine = Number(p.price);
  const prices = p.close.map((c) => Number(c.price));
  const median = p.median != null ? Number(p.median) : null;
  const all = [mine, ...prices];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const at = (v: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100);
  const gap = median ? Math.round(((mine - median) / median) * 100) : null;
  const closest = [...p.close]
    .sort((x, y) => Math.abs(Number(x.price) - mine) - Math.abs(Number(y.price) - mine))
    .map((c) => ({ ...c, diff: Math.round((Number(c.price) - mine) * 1000) / 1000 }));
  return {
    mine,
    median,
    lo: prices.length ? Math.min(...prices) : mine,
    hi: prices.length ? Math.max(...prices) : mine,
    at,
    gap,
    stores: new Set(p.close.map((c) => c.store.name)).size,
    closest,
  };
}

export interface BenchRow {
  key: string;
  unit: string;
  mine?: number | null;
  median?: number | null;
  low?: number | null;
  high?: number | null;
  under_five: boolean;
  better?: boolean | null;
}

/** A bench row on its range (low = 10th percentile, high = 90th), kept inside 4-96 %. */
export function benchPlaces(r: BenchRow): { mine: number; median: number } | null {
  if (r.under_five || r.median == null || r.mine == null) return null;
  const lo = r.low ?? 0;
  const span = (r.high ?? 0) - lo || 1;
  const at = (v: number) => Math.min(96, Math.max(4, ((v - lo) / span) * 100));
  return { mine: at(r.mine), median: at(r.median) };
}

/** How many points a percent row is from the median (0 for the other units). */
export function benchGap(r: BenchRow): number {
  return r.unit === "percent" && r.mine != null && r.median != null
    ? Math.round(Math.abs(r.mine - r.median))
    : 0;
}

/** A hashtag's trend colour: up in the text colour, down or flat muted (the sign says which). */
export function trendTone(percent: number | null | undefined): keyof ThemeColors {
  const p = percent ?? 0;
  return p > 0 ? "text" : "muted";
}

/** "+12 %", "−4 %" or nothing (no week before). */
export function trendText(percent: number | null | undefined): string {
  if (percent == null) return "";
  return ` (${percent > 0 ? "+" : ""}${percent} %)`;
}

/** A dot's colour in the products row of "Les prix". */
export function positionTone(position: PriceItem["position"]): keyof ThemeColors {
  // one accent on the phone: red for a price above the market (worth a look), the rest neutral
  return position === "above" ? "redText" : position === "below" ? "muted" : "lineHi";
}

/* ---------------------------------------------------------------- holes 2026-10-16 */

/** "Voir plus": the next page under the first one, a row already shown kept once (by `key`). */
export function appendPage<T, K>(now: readonly T[], next: readonly T[], keyOf: (row: T) => K): T[] {
  const seen = new Set(now.map(keyOf));
  return [...now, ...next.filter((x) => !seen.has(keyOf(x)))];
}

/** The trust card's image of a format (QR for the bio card, the square post, the story PNG). */
export function cardImageUrl(origin: string, slug: string, image: "qr" | "post" | "story"): string {
  return `${origin.replace(/\/+$/, "")}/api/v1/public/cards/${encodeURIComponent(slug)}/${image}.png`;
}

/** A card preview's size on the phone: the drawn size, narrowed to the room there is. */
export function fitPreview(
  shape: { w: number; h: number },
  room: number,
): { width: number; height: number } {
  const width = room > 0 ? Math.min(shape.w, room) : shape.w;
  return { width, height: Math.round((width * shape.h) / shape.w) };
}

/** The link the card's footer shows (without the scheme), or null before a card exists. */
export function cardLink(url: string | null | undefined): string | null {
  return url ? url.replace(/^https?:\/\//, "") : null;
}

export interface WeeklyPreviewLike {
  orders: number;
  orders_before: number;
  returned: number;
  returned_top_governorate?: { name: unknown } | null;
  best_product?: { name: string } | null;
  answer_hours_avg?: number | null;
  cash_waiting: string;
}

/**
 * "Ce que vous recevrez lundi à 9 h": the five lines of the Monday summary as its words say them
 * (`dashboard.settings.monday.lines.*`), with the values each one takes.
 */
export function mondayLines(
  p: WeeklyPreviewLike,
  locale: string,
): { key: string; values?: Record<string, string | number> }[] {
  const diff = p.orders - p.orders_before;
  return [
    diff > 0
      ? { key: "ordersMore", values: { n: p.orders, diff } }
      : diff < 0
        ? { key: "ordersLess", values: { n: p.orders, diff: -diff } }
        : { key: "ordersSame", values: { n: p.orders } },
    p.returned
      ? p.returned_top_governorate
        ? {
            key: "returnedFrom",
            values: { n: p.returned, place: nameOf(p.returned_top_governorate.name, locale) },
          }
        : { key: "returned", values: { n: p.returned } }
      : { key: "returnedNone" },
    p.best_product
      ? { key: "best", values: { product: p.best_product.name } }
      : { key: "bestNone" },
    p.answer_hours_avg != null
      ? { key: "answer", values: { h: Math.max(1, Math.round(p.answer_hours_avg)) } }
      : { key: "answerNone" },
    Number(p.cash_waiting) > 0
      ? { key: "cash", values: { v: p.cash_waiting } }
      : { key: "cashNone" },
  ];
}

/** "Congés prévus": the days the form starts from (the planned ones, else today to in 3 days). */
export function holidayDraft(
  planned: { first_day: string; last_day: string } | null | undefined,
  today: string,
  inThree: string,
): { first: string; last: string } {
  return planned
    ? { first: planned.first_day, last: planned.last_day }
    : { first: today, last: inThree };
}

/** A late or returned parcel can be reported: the claim window about its delivery company. */
export function reportCompanyHref(newClaim: string, orderId: string): string {
  return `${newClaim}?order=${encodeURIComponent(orderId)}&about=company`;
}
