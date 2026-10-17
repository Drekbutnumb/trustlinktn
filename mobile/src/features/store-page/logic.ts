/**
 * The phone's own pure rules of the store page (tested in `__tests__/logic.test.ts`). The website's
 * rules come synced in `./store/rules.ts` (block order, pins, out of ten, the layouts and their
 * tabs, price bands, the products' months, the reply bars, the delivery table...); these add what
 * the phone needs on top: reading the API's loose shapes, the tint tokens, the blocks' hidden
 * state, the hours of a day, links, the products' columns, the disputes' counts and the words of
 * an owner's failed change.
 */
import { categoryIcon } from "@/components/brand/product";
import type { IconName } from "@/components/ui";
import { toSegments, type MaskedTextIn } from "@/lib/masked-text";
import type { ThemeColors } from "@/theme";

import {
  BLOCKS,
  DISPUTE_STATES,
  TINTS,
  type Block,
  type CardSize,
  type ProductView,
  type Tab,
} from "./store/data";
import { blockOrder, outOfTen, rawCounts } from "./store/rules";

/* ---------------------------------------------------------------- reading the API's shapes */

export type Any = Record<string, unknown>;
export const obj = (v: unknown): Any =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Any) : {};
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export const list = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : []);

/* ---------------------------------------------------------------- the tabs */

/** The count beside a tab (the website's: the reviews count on "Acheteurs"; none on Vitrine/Infos). */
export function tabCount(tab: Tab, counts: Any): number {
  if (tab === "showcase" || tab === "infos") return 0;
  return num(counts[tab === "buyers" ? "reviews" : tab]);
}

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

/** "12 rue de Marseille, Tunis": the shop's declared address with its governorate. */
export function fullAddress(address: string, governorate: string): string {
  return [address.trim(), governorate.trim()].filter(Boolean).join(", ");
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

/** Is it a month the API gives ("2026-10"), not the "—" of an undated product? */
export const isMonth = (month: string): boolean => /^\d{4}-\d{2}$/.test(month);

/** The rating's fill, 0..100, for the stars drawn over grey ones. */
export const starsFill = (avg: number): number =>
  Math.max(0, Math.min(100, Math.round((avg / 5) * 100)));

/**
 * "Comme sur la photo" as the record shows it (`as_pictured`: yes, answered, `min_answers`, a
 * setting): a score out of ten once enough buyers answered ("9 sur 10"), the two counts below that
 * ("1 sur 2", never "5 sur 10" made of two answers), "—" with no answer. `boxes` / `filled`: the
 * row of little boxes (ten for a score, one per answer below the minimum, at most ten).
 */
export function picturedShown(pictured: Any): {
  ten: number | null;
  raw: { yes: number; answered: number } | null;
  boxes: number;
  filled: number;
} {
  const min = num(pictured.min_answers) || 1;
  const ten = outOfTen(num(pictured.yes), num(pictured.answered), min);
  const raw = rawCounts(num(pictured.yes), num(pictured.answered), min);
  return {
    ten,
    raw,
    boxes: raw ? Math.min(raw.answered, 10) : 10,
    filled: raw ? Math.min(raw.yes, 10) : (ten ?? 0),
  };
}

/** The product ids a products answer shows (flat list or month groups), for the audience count. */
export function productIds(d: unknown): string[] {
  const o = obj(d);
  const items = [...list(o.items), ...list(o.groups).flatMap((g) => list(g.items))];
  return items.map((x) => x.id).filter((id): id is string => typeof id === "string");
}

/* ---------------------------------------------------------------- the products tab */

/**
 * The columns of the products on a phone (the website's grid shrunk to its narrow widths): the
 * grid shows 2 large or 3 small cards a row, the lookbook 1 large or 2 small; the list and the
 * "Fil" one.
 */
export function columnsOf(view: ProductView, size: CardSize): number {
  if (view === "grid") return size === "small" ? 3 : 2;
  if (view === "look") return size === "small" ? 2 : 1;
  return 1;
}

/** Cut a list into rows of `n` (the grid's rows; the last one may be shorter). */
export function rowsOf<T>(items: readonly T[], n: number): T[][] {
  const size = Math.max(1, Math.floor(n));
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

/** The word over a product in "Fil": its price came down, it is sold out, or it went online. */
export function timelineWord(p: Any): "priceDrop" | "soldOut" | "online" {
  if (p.price_drop) return "priceDrop";
  if (p.sold_out) return "soldOut";
  return "online";
}

/** Does any filter narrow the products (then an empty list offers "Tout afficher")? */
export function isFiltered(
  q: string,
  category: string | null,
  inStock: boolean,
  band: string | null,
): boolean {
  return !!(q || category || inStock || band);
}

/* ---------------------------------------------------------------- the disputes tab */

/** A public text as the API gives it (`{text, masks}`) or a plain string; null for anything else. */
export function maskedIn(v: unknown): MaskedTextIn | null {
  if (typeof v === "string") return { text: v, masks: [] };
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Partial<MaskedTextIn>;
    return {
      text: typeof o.text === "string" ? o.text : null,
      masks: Array.isArray(o.masks) ? o.masks : [],
      withheld: o.withheld,
    };
  }
  return null;
}

/** Does a public text have something to show (not empty, not withheld)? */
export const hasMaskedText = (v: unknown): boolean => toSegments(maskedIn(v)).length > 0;

/** A public text withheld because it used a label word (it shows a note instead). */
export const isWithheld = (v: unknown): boolean => obj(v).withheld === true;

export type DisputeState = keyof typeof DISPUTE_STATES;

/** A dispute's public state (the evidence's state); anything unknown reads as "Non vérifié". */
export function disputeState(code: unknown): DisputeState {
  const c = str(code);
  return c in DISPUTE_STATES ? (c as DisputeState) : "unverified";
}

/** The state chip's look as drawn: the dot's colour token and a dashed border for "Non vérifié". */
export function disputeLook(state: DisputeState): { dot: keyof ThemeColors; dashed: boolean } {
  if (state === "verified") return { dot: "green", dashed: false };
  if (state === "final_review") return { dot: "warnText", dashed: false };
  return { dot: "muted", dashed: true };
}

/** A dispute without an outcome yet: where it stands (the API's status codes). */
export function disputeStatusKey(status: unknown): "waiting" | "disputed" | "unanswered" | "open" {
  const s = str(status);
  if (s === "awaiting_response") return "waiting";
  if (s === "disputed") return "disputed";
  if (s === "unanswered") return "unanswered";
  return "open";
}

/**
 * The three counts over the disputes, exact facts of the facts record kept by TrustLinkTN:
 * resolved with the buyer, answered by the store, and the public ones it did not answer.
 */
export function disputeStats(
  record: Any,
): { key: "resolved" | "answered" | "unanswered"; n: number; dot: keyof ThemeColors }[] {
  return [
    { key: "resolved", n: num(record.resolved), dot: "green" },
    { key: "answered", n: num(record.answered), dot: "blue" },
    {
      key: "unanswered",
      n: Math.max(0, num(record.public) - num(record.answered)),
      dot: "muted",
    },
  ];
}

/* ---------------------------------------------------------------- the owner's changes */

/** What went wrong with a cover or a logo, in words (a visible number, not a picture, else). */
export function pictureProblem(code: unknown): "flagged" | "notPicture" | "failed" {
  const c = str(code);
  if (c === "media_flagged") return "flagged";
  if (c === "media_not_found" || c === "invalid_input") return "notPicture";
  return "failed";
}

/** What went wrong with her words (a number or a label word is refused, as in communities). */
export function wordsProblem(code: unknown): "badWords" | "failed" {
  const c = str(code);
  return c === "phone_number_not_allowed" || c === "accusation_not_allowed" ? "badWords" : "failed";
}

/** Does a picked file look like a picture the page takes (PNG, JPEG, WebP; the server judges)? */
export function isPicture(mime: string | null | undefined, name: string | null | undefined) {
  const type = (mime ?? "").toLowerCase();
  if (type) return type === "image/png" || type === "image/jpeg" || type === "image/webp";
  return /\.(png|jpe?g|webp)$/i.test(name ?? "");
}
