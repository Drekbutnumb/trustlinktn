/**
 * The phone's own pure rules of the store page (tested in `__tests__/logic.test.ts`). The website's
 * rules come synced in `./store/rules.ts` (block order, pins, out of ten, reply dial...); these add
 * what the phone needs on top: reading the API's loose shapes, the layouts as drawn, the tint
 * tokens, the blocks' hidden state, the hours of a day, links.
 */
import type { IconName } from "@/components/ui";
import type { ThemeColors } from "@/theme";

import { BLOCKS, TABS, TINTS, type Block, type Tab } from "./store/data";
import { blockOrder } from "./store/rules";

/* ---------------------------------------------------------------- reading the API's shapes */

export type Any = Record<string, unknown>;
export const obj = (v: unknown): Any => (v && typeof v === "object" && !Array.isArray(v) ? (v as Any) : {});
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export const list = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : []);

/* ---------------------------------------------------------------- layouts (drawing store-desktop) */

/** The three layouts of a store page (lookup `store_layouts`), as drawn. */
export const LAYOUTS = ["vitrine", "journal", "catalogue"] as const;
export type Layout = (typeof LAYOUTS)[number];

export function layoutOf(code: unknown): Layout {
  return (LAYOUTS as readonly unknown[]).includes(code) ? (code as Layout) : "vitrine";
}

/**
 * The tabs in the layout's order. As drawn, "Journal" opens on the posts and "Catalogue" on the
 * products; the Vitrine stays one tab away in both, so nothing of the website's page is lost.
 */
export function tabsFor(layout: Layout): Tab[] {
  if (layout === "journal") return ["posts", "showcase", "products", "buyers", "disputes", "infos"];
  if (layout === "catalogue") return ["products", "showcase", "posts", "buyers", "disputes", "infos"];
  return [...TABS];
}

/** The tab whose name the layout gives (Journal / Catalogue), else null (the store's words). */
export function layoutTabName(layout: Layout, tab: Tab): Layout | null {
  if (layout === "journal" && tab === "posts") return "journal";
  if (layout === "catalogue" && tab === "products") return "catalogue";
  return null;
}

/** The count beside a tab (the website's: the reviews count on "Acheteurs"; none on Vitrine/Infos). */
export function tabCount(tab: Tab, counts: Any): number {
  if (tab === "showcase" || tab === "infos") return 0;
  return num(counts[tab === "buyers" ? "reviews" : tab]);
}

/**
 * The layouts' small drawings in the display sheet (drawing `WIRE`): boxes in a 100 x 100 frame,
 * `[x, y, w, h, kind]` (1 = the cover, 2 = the logo).
 */
export const WIRES: Record<Layout, readonly (readonly number[])[]> = {
  vitrine: [
    [6, 8, 88, 30, 1],
    [6, 46, 40, 46],
    [50, 46, 44, 21],
    [50, 71, 44, 21],
  ],
  journal: [
    [6, 8, 88, 20, 1],
    [43, 20, 14, 26, 2],
    [22, 54, 56, 14],
    [22, 72, 56, 22],
  ],
  catalogue: [
    [6, 8, 88, 11, 1],
    [6, 25, 20, 67],
    [30, 25, 19, 31],
    [52, 25, 19, 31],
    [74, 25, 20, 31],
    [30, 61, 19, 31],
    [52, 61, 19, 31],
    [74, 61, 20, 31],
  ],
};

/* ---------------------------------------------------------------- the store's tint */

export type Tint = (typeof TINTS)[number];

export function tintOfStore(code: unknown): Tint {
  return (TINTS as readonly unknown[]).includes(code) ? (code as Tint) : "sable";
}

/** The tint's two tokens: `hi` (light, `--tint-<k>`) and `deep` (`--tint-<k>-deep`). */
export function tintTokens(code: unknown): { hi: keyof ThemeColors; deep: keyof ThemeColors } {
  const k = tintOfStore(code);
  const cap = k.charAt(0).toUpperCase() + k.slice(1);
  return { hi: `tint${cap}` as keyof ThemeColors, deep: `tint${cap}Deep` as keyof ThemeColors };
}

/** The tint as text: the light one on the dark theme, the deep one on the light theme (as drawn). */
export function tintTextToken(code: unknown, mode: "dark" | "light"): keyof ThemeColors {
  const { hi, deep } = tintTokens(code);
  return mode === "dark" ? hi : deep;
}

/* ---------------------------------------------------------------- photos and the cover */

/**
 * The line icon of a category (the website's `CATEGORY_ICONS`, components/brand/ProductPhoto.tsx,
 * which the phone cannot sync: a category not listed shows a tag).
 */
export const CATEGORY_ICONS: Record<string, IconName> = {
  fashion: "dress",
  beauty: "sparkles",
  home: "box",
  electronics: "phone",
  food_craft: "bag",
  kids: "star",
  books: "clipboard",
};

export const categoryIcon = (code: string | null | undefined): IconName =>
  (code && CATEGORY_ICONS[code]) || "tag";

/** A stable tint for a product without a photo (the website's `tintOf`). */
export function placeholderTint(seed: string): Tint {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length]!;
}

/** What the cover shows without a photo: the kinds of its pinned products, else its categories. */
export function coverIcons(page: Any): IconName[] {
  const pinned = list(obj(page.showcase).pinned).map((x) => str(x.category_code));
  const cats = list(page.categories).map((c) => str(c.code));
  const codes = (pinned.some(Boolean) ? pinned : cats).filter(Boolean).slice(0, 3);
  return codes.map((c) => categoryIcon(c));
}

/** Two letters for a logo without a picture ("Chic Store" -> "CS"). */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("")
    .toUpperCase();
}

/** An absolute URL for an image (the API may give a path on its own origin). */
export function absUrl(url: string, origin: string): string {
  if (!url) return "";
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

/** The first photo of a product card (Marché card or showcase card), thumbnail first. */
export function photoOf(p: Any): string {
  const photo = obj(Array.isArray(p.photos) ? p.photos[0] : p.photo);
  return str(photo.thumb_url) || str(photo.url);
}

/* ---------------------------------------------------------------- the owner's showcase blocks */

/**
 * The display sheet's blocks from what the page shows: the shown ones in the store's order, then
 * the hidden ones (the website's panel loses a hidden block for good; here it can come back).
 */
export function blocksState(saved: readonly string[]): { order: Block[]; hidden: Block[] } {
  const shown = blockOrder(saved);
  const hidden = BLOCKS.filter((b) => !shown.includes(b));
  return { order: [...shown, ...hidden], hidden };
}

/** The blocks to save: the shown ones, in order. */
export function shownBlocks(order: readonly Block[], hidden: readonly Block[]): Block[] {
  return order.filter((b) => !hidden.includes(b));
}

/** Hide or show a block; the last shown block stays (an empty list would mean "the default"). */
export function toggleHidden(order: readonly Block[], hidden: readonly Block[], b: Block): Block[] {
  if (hidden.includes(b)) return hidden.filter((x) => x !== b);
  if (shownBlocks(order, hidden).length <= 1) return [...hidden];
  return [...hidden, b];
}

/* ---------------------------------------------------------------- the shop's hours */

/** "09:00–13:00, 15:00–19:00" for a day's slots; "" when closed. */
export function daySlots(days: Any, day: string): string {
  const slots = Array.isArray(days[day]) ? (days[day] as unknown[]) : [];
  return slots
    .map((s) => (Array.isArray(s) ? s.filter((x) => typeof x === "string").join("–") : ""))
    .filter(Boolean)
    .join(", ");
}

/** Today's key in the Tunis week, Monday first ("mon".."sun"). */
export function todayKey(now: Date = new Date()): string {
  const keys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Africa/Tunis" })
    .format(now)
    .toLowerCase()
    .slice(0, 3);
  return keys.includes(day) ? day : keys[now.getDay()]!;
}

/* ---------------------------------------------------------------- links */

/** "#robes" for a hashtag the API gives with or without its sign. */
export const hashtag = (h: string): string => (h.startsWith("#") ? h : `#${h}`);

/** The Marché's search for a hashtag (a hashtag is a search key, not a page). */
export const hashtagSearch = (h: string): string => `/market?q=${encodeURIComponent(hashtag(h))}`;

/** A `tel:` link without spaces. */
export const telLink = (phone: string): string => `tel:${phone.replace(/\s+/g, "")}`;

/** A month "2026-10" as a date in the middle of it (the products' timeline). */
export const monthDate = (month: string): Date => new Date(`${month}-15T12:00:00`);

/** The rating's fill, 0..100, for the stars drawn over grey ones. */
export const starsFill = (avg: number): number => Math.max(0, Math.min(100, Math.round((avg / 5) * 100)));

/** The product ids a products answer shows (flat list or month groups), for the audience count. */
export function productIds(d: unknown): string[] {
  const o = obj(d);
  const items = [...list(o.items), ...list(o.groups).flatMap((g) => list(g.items))];
  return items.map((x) => x.id).filter((id): id is string => typeof id === "string");
}
