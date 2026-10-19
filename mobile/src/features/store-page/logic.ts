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

export type Any = Record<string, unknown>;
export const obj = (v: unknown): Any =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Any) : {};
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export const list = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : []);

export function tabCount(tab: Tab, counts: Any): number {
  if (tab === "showcase" || tab === "infos") return 0;
  return num(counts[tab === "buyers" ? "reviews" : tab]);
}

export type Tint = (typeof TINTS)[number];

export function tintOfStore(code: unknown): Tint {
  return (TINTS as readonly unknown[]).includes(code) ? (code as Tint) : "sable";
}

export function tintTokens(code: unknown): { hi: keyof ThemeColors; deep: keyof ThemeColors } {
  const k = tintOfStore(code);
  const cap = k.charAt(0).toUpperCase() + k.slice(1);
  return { hi: `tint${cap}` as keyof ThemeColors, deep: `tint${cap}Deep` as keyof ThemeColors };
}

export function tintTextToken(code: unknown, mode: "dark" | "light"): keyof ThemeColors {
  const { hi, deep } = tintTokens(code);
  return mode === "dark" ? hi : deep;
}

export function coverIcons(page: Any): IconName[] {
  const pinned = list(obj(page.showcase).pinned).map((x) => str(x.category_code));
  const cats = list(page.categories).map((c) => str(c.code));
  const codes = (pinned.some(Boolean) ? pinned : cats).filter(Boolean).slice(0, 3);
  return codes.map((c) => categoryIcon(c));
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("")
    .toUpperCase();
}

export function absUrl(url: string, origin: string): string {
  if (!url) return "";
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

export function photoOf(p: Any): string {
  const photo = obj(Array.isArray(p.photos) ? p.photos[0] : p.photo);
  return str(photo.thumb_url) || str(photo.url);
}

export function blocksState(saved: readonly string[]): { order: Block[]; hidden: Block[] } {
  const shown = blockOrder(saved);
  const hidden = BLOCKS.filter((b) => !shown.includes(b));
  return { order: [...shown, ...hidden], hidden };
}

export function shownBlocks(order: readonly Block[], hidden: readonly Block[]): Block[] {
  return order.filter((b) => !hidden.includes(b));
}

export function toggleHidden(order: readonly Block[], hidden: readonly Block[], b: Block): Block[] {
  if (hidden.includes(b)) return hidden.filter((x) => x !== b);
  if (shownBlocks(order, hidden).length <= 1) return [...hidden];
  return [...hidden, b];
}

export function daySlots(days: Any, day: string): string {
  const slots = Array.isArray(days[day]) ? (days[day] as unknown[]) : [];
  return slots
    .map((s) => (Array.isArray(s) ? s.filter((x) => typeof x === "string").join("–") : ""))
    .filter(Boolean)
    .join(", ");
}

export function todayKey(now: Date = new Date()): string {
  const keys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Africa/Tunis" })
    .format(now)
    .toLowerCase()
    .slice(0, 3);
  return keys.includes(day) ? day : keys[now.getDay()]!;
}

export function fullAddress(address: string, governorate: string): string {
  return [address.trim(), governorate.trim()].filter(Boolean).join(", ");
}

export const hashtag = (h: string): string => (h.startsWith("#") ? h : `#${h}`);

export const hashtagSearch = (h: string): string => `/market?q=${encodeURIComponent(hashtag(h))}`;

export const telLink = (phone: string): string => `tel:${phone.replace(/\s+/g, "")}`;

export const monthDate = (month: string): Date => new Date(`${month}-15T12:00:00`);

export const isMonth = (month: string): boolean => /^\d{4}-\d{2}$/.test(month);

export const starsFill = (avg: number): number =>
  Math.max(0, Math.min(100, Math.round((avg / 5) * 100)));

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

export function productIds(d: unknown): string[] {
  const o = obj(d);
  const items = [...list(o.items), ...list(o.groups).flatMap((g) => list(g.items))];
  return items.map((x) => x.id).filter((id): id is string => typeof id === "string");
}

export function columnsOf(view: ProductView, size: CardSize): number {
  if (view === "grid") return size === "small" ? 3 : 2;
  if (view === "look") return size === "small" ? 2 : 1;
  return 1;
}

export function rowsOf<T>(items: readonly T[], n: number): T[][] {
  const size = Math.max(1, Math.floor(n));
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

export function timelineWord(p: Any): "priceDrop" | "soldOut" | "online" {
  if (p.price_drop) return "priceDrop";
  if (p.sold_out) return "soldOut";
  return "online";
}

export function isFiltered(
  q: string,
  category: string | null,
  inStock: boolean,
  band: string | null,
): boolean {
  return !!(q || category || inStock || band);
}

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

export const hasMaskedText = (v: unknown): boolean => toSegments(maskedIn(v)).length > 0;

export const isWithheld = (v: unknown): boolean => obj(v).withheld === true;

export type DisputeState = keyof typeof DISPUTE_STATES;

export function disputeState(code: unknown): DisputeState {
  const c = str(code);
  return c in DISPUTE_STATES ? (c as DisputeState) : "unverified";
}

export function disputeLook(state: DisputeState): { dot: keyof ThemeColors; dashed: boolean } {
  if (state === "verified") return { dot: "green", dashed: false };
  if (state === "final_review") return { dot: "warnText", dashed: false };
  return { dot: "muted", dashed: true };
}

export function disputeStatusKey(status: unknown): "waiting" | "disputed" | "unanswered" | "open" {
  const s = str(status);
  if (s === "awaiting_response") return "waiting";
  if (s === "disputed") return "disputed";
  if (s === "unanswered") return "unanswered";
  return "open";
}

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

export function pictureProblem(code: unknown): "flagged" | "notPicture" | "failed" {
  const c = str(code);
  if (c === "media_flagged") return "flagged";
  if (c === "media_not_found" || c === "invalid_input") return "notPicture";
  return "failed";
}

export function wordsProblem(code: unknown): "badWords" | "failed" {
  const c = str(code);
  return c === "phone_number_not_allowed" || c === "accusation_not_allowed" ? "badWords" : "failed";
}

export function isPicture(mime: string | null | undefined, name: string | null | undefined) {
  const type = (mime ?? "").toLowerCase();
  if (type) return type === "image/png" || type === "image/jpeg" || type === "image/webp";
  return /\.(png|jpe?g|webp)$/i.test(name ?? "");
}
