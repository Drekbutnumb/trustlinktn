import type { IconName } from "@/components/ui";
import { formatDinars } from "@/lib/money";
import { disputeHref, postHref, productHref, ROUTES, storeHref } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

import { KIND_LOOK } from "./web/data";

export type Any = Record<string, unknown>;
export const obj = (v: unknown): Any => (v && typeof v === "object" ? (v as Any) : {});
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
export const list = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : []);

export type Tr = (key: string, values?: Record<string, string | number>) => string;

export type Layout = "grid" | "list";
export const LAYOUT_KEY = "tl_saved_layout";
export const LAYOUTS: readonly Layout[] = ["grid", "list"];
export function parseLayout(stored: string | null | undefined): Layout {
  return stored === "grid" ? "grid" : "list";
}

export function tokenOf(cssVar: string): keyof ThemeColors {
  const name = cssVar
    .replace(/^var\(\s*/, "")
    .replace(/\s*\)$/, "")
    .replace(/^--/, "");
  return name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

export function lookOf(type: string): { icon: IconName; color: keyof ThemeColors } {
  const look = KIND_LOOK[type as keyof typeof KIND_LOOK];
  return look
    ? { icon: look.icon, color: tokenOf(look.color) }
    : { icon: "bookmark", color: "muted" };
}

export interface Since {
  changed: number;
  drops: number;
  back: number;
  fresh: number;
  gone: number;
}

const FRESH_KEYS = [
  "new_results",
  "new_products",
  "new_posts",
  "new_comments",
  "new_turns",
] as const;

export function sinceOf(items: Any[]): Since {
  const changed = items.filter((i) => i.unseen === true);
  return {
    changed: changed.length,
    drops: changed.filter((i) => num(obj(i.changes).dropped_by) > 0).length,
    back: changed.filter((i) => obj(i.changes).back_in_stock === true).length,
    fresh: changed.filter((i) => FRESH_KEYS.reduce((n, k) => n + num(obj(i.changes)[k]), 0) > 0)
      .length,
    gone: items.filter((i) => isGone(i)).length,
  };
}

export function isGone(it: Any): boolean {
  const ch = obj(it.changes);
  return ch.sold_out === true || ch.off_sale === true;
}

export const SINCE_CHIPS = [
  { k: "drops", dot: "green" },
  { k: "back", dot: "green" },
  { k: "fresh", dot: "blue" },
  { k: "gone", dot: "faint" },
] as const satisfies readonly { k: keyof Since; dot: keyof ThemeColors }[];

export function itemId(it: Any): string {
  const item = obj(it.item);
  return (
    str(item.id) || str(item.profile_id) || str(item.case_number) || str(it.key).split(":")[1] || ""
  );
}

export function itemTitle(it: Any): string {
  const item = obj(it.item);
  return (
    str(item.name) ||
    str(item.title) ||
    str(obj(item.title).text) ||
    str(obj(item.query).q) ||
    str(item.case_number)
  );
}

export function itemHref(it: Any): string | null {
  const type = str(it.type);
  const item = obj(it.item);
  if (it.item == null) return null;
  const id = itemId(it);
  switch (type) {
    case "product":
      return id ? productHref(id) : null;
    case "post":
      return id ? postHref(id) : null;
    case "dispute":
      return disputeHref(str(item.case_number) || id);
    case "store":
      return str(item.slug) ? storeHref(str(item.slug)) : null;
    case "search":
      return `${ROUTES.market}?q=${encodeURIComponent(str(obj(item.query).q))}`;
    default:
      return null;
  }
}

export function subLine(it: Any, t: Tr, locale: string): string {
  const type = str(it.type);
  const item = obj(it.item);
  const query = obj(item.query);
  const state = str(item.public_state);
  const parts =
    type === "product"
      ? [
          str(obj(item.store).name),
          list(item.sizes)
            .filter((s) => s.in_stock !== false)
            .map((s) => str(s.code).toUpperCase())
            .join(", "),
        ]
      : type === "post"
        ? [
            t("sub.post", {
              author: str(obj(item.author).display_name) || str(obj(item.author).name) || "",
              community: str(obj(item.community).name),
            }),
          ]
        : type === "dispute"
          ? [
              str(obj(item.respondent).name)
                ? t("sub.dispute", { name: str(obj(item.respondent).name) })
                : str(item.case_number),
              state === "verified"
                ? t("sub.verified")
                : state === "final_review"
                  ? t("sub.finalReview")
                  : state === "unverified"
                    ? t("sub.unverified")
                    : "",
            ]
          : type === "search"
            ? [
                query.price_min != null
                  ? t("sub.min", { n: formatDinars(query.price_min as string, locale) })
                  : "",
                query.price_max != null
                  ? t("sub.max", { n: formatDinars(query.price_max as string, locale) })
                  : "",
                item.last_count != null ? t("sub.count", { n: num(item.last_count) }) : "",
              ]
            : type === "store"
              ? [
                  str(item.verification_kind) === "native"
                    ? t("sub.storeNative")
                    : str(item.verification_kind)
                      ? t("sub.storeSocial")
                      : "",
                ]
              : [];
  return parts.filter(Boolean).join(" · ");
}

export type NewsTone = "green" | "blue" | "muted";

export function newsOf(it: Any, t: Tr): { tone: NewsTone; text: string }[] {
  const ch = obj(it.changes);
  const out: ({ tone: NewsTone; text: string } | null)[] = [
    ch.back_in_stock ? { tone: "green", text: t("changes.back") } : null,
    isGone(it) ? { tone: "muted", text: t("changes.soldOut") } : null,
    num(ch.new_results)
      ? { tone: "blue", text: t("changes.newResults", { n: num(ch.new_results) }) }
      : null,
    num(ch.new_products)
      ? { tone: "blue", text: t("changes.newProducts", { n: num(ch.new_products) }) }
      : null,
    num(ch.new_posts)
      ? { tone: "blue", text: t("changes.newPosts", { n: num(ch.new_posts) }) }
      : null,
    num(ch.new_comments)
      ? { tone: "blue", text: t("changes.newComments", { n: num(ch.new_comments) }) }
      : null,
    num(ch.new_turns)
      ? { tone: "blue", text: t("changes.newTurns", { n: num(ch.new_turns) }) }
      : null,
    str(obj(ch.state_changed).to) ? { tone: "blue", text: t("changes.state") } : null,
  ];
  return out.filter((n): n is { tone: NewsTone; text: string } => n !== null);
}

export interface Bars {
  atSave: number;
  now: number;
  delta: number;
  top: number;
}

export function barsOf(it: Any): Bars | null {
  const ch = obj(it.changes);
  const atSave = num(ch.price_at_save);
  const now = num(ch.price_now);
  if (str(it.type) !== "product" || atSave <= 0 || now <= 0 || isGone(it)) return null;
  return {
    atSave,
    now,
    delta: Math.round((now - atSave) * 1000) / 1000,
    top: Math.max(atSave, now, 1),
  };
}

export const barHeight = (value: number, top: number) =>
  Math.max(22, Math.round((value / top) * 100));

export function deltaText(bars: Bars, t: Tr, locale: string): string {
  if (bars.delta < 0) return t("changes.dropped", { n: formatDinars(-bars.delta, locale) });
  if (bars.delta > 0) return t("changes.up", { n: formatDinars(bars.delta, locale) });
  return t("changes.same");
}

export function priceOf(it: Any): string | number | null {
  const item = obj(it.item);
  const p = item.promo_price ?? item.price;
  return typeof p === "string" || typeof p === "number" ? p : null;
}

export function absolute(url: string, origin: string): string {
  if (!url) return "";
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

export function photoOf(item: Any, origin: string): string | null {
  const ph = obj(list(item.photos)[0] ?? item.photo);
  const url = str(ph.thumb_url) || str(ph.url);
  return url ? absolute(url, origin) : null;
}

export function swatchesOf(
  everything: Any[],
  listId: string | null,
  origin: string,
): { seed: string; url: string | null; category: string | null }[] {
  return everything
    .filter((i) => i.type === "product" && (listId === null || str(i.list_id) === listId))
    .slice(0, 3)
    .map((i) => {
      const it = obj(i.item);
      return {
        seed: str(it.id) || str(i.key),
        url: photoOf(it, origin),
        category: str(it.category_code) || null,
      };
    });
}

export interface WatchRow {
  id: string;
  name: string;
  store: string;
  history: string;
  own: { name: string; price: string } | null;
}

export function watchRows(page: unknown, locale: string): WatchRow[] {
  return list(obj(page).items).map((r) => {
    const prod = obj(r.product);
    const own = obj(r.nearest_own);
    return {
      id: str(prod.id),
      name: str(prod.name),
      store: str(obj(prod.store).name),
      history: list(r.price_history)
        .map((h) => formatDinars(h.price as string, locale))
        .join(" → "),
      own: str(own.name)
        ? { name: str(own.name), price: formatDinars(own.price as string, locale) }
        : null,
    };
  });
}

export function pageLimit(
  shown: { key: string; count: number },
  key: string,
  size: number,
  most: number,
): number {
  const keep = shown.key === key ? shown.count : 0;
  return Math.min(most, Math.max(size, keep));
}

export const pageKey = (kind: string, list: string | null, q: string) =>
  `${kind}|${list ?? ""}|${q}`;

export function appendItems(items: Any[], more: Any[]): Any[] {
  const seen = new Set(items.map((i) => str(i.key)));
  return [...items, ...more.filter((i) => !seen.has(str(i.key)))];
}

export function restoreBody(it: Any): {
  note?: string;
  list_id?: string;
  alert_price?: boolean;
} {
  const note = str(it.note);
  const list = str(it.list_id);
  return {
    ...(note ? { note } : {}),
    ...(list ? { list_id: list } : {}),
    ...(str(it.type) === "product" && it.alert_price === true ? { alert_price: true } : {}),
  };
}

export function searchAgain(it: Any): {
  query: Record<string, unknown>;
  name: string | null;
  alert_new: boolean;
} {
  const item = obj(it.item);
  return {
    query: obj(item.query),
    name: str(item.name) || null,
    alert_new: it.alert_new !== false,
  };
}

export function weekChange(
  saves: number,
  before: number,
): { dir: "up" | "down" | "same"; n: number } {
  const d = saves - before;
  return d > 0 ? { dir: "up", n: d } : d < 0 ? { dir: "down", n: -d } : { dir: "same", n: 0 };
}

export function shareUrl(it: Any, webOrigin: string): string | null {
  const href = itemHref(it);
  return href ? `${webOrigin.replace(/\/+$/, "")}${href}` : null;
}
