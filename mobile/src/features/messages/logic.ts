import { dashboardHref, orderHref, productHref, ROUTES, storeOrderHref } from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import type { ThemeColors } from "@/theme";

import type { StreamItem } from "./web/api";
import { LABEL_ERRORS, withDays, type Guard } from "./web/rules";

export const TINTS = ["Sable", "Terracotta", "Olive", "Ocean", "Prune", "Ardoise"] as const;
export type Tint = (typeof TINTS)[number];

export function tintOf(seed: string): Tint {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length]!;
}

export function tintTokens(seed: string): { base: keyof ThemeColors; deep: keyof ThemeColors } {
  const tint = tintOf(seed);
  return { base: `tint${tint}` as keyof ThemeColors, deep: `tint${tint}Deep` as keyof ThemeColors };
}

export function partySeed(
  other: { profile_id?: string | null; slug?: string | null; name?: string | null },
  fallback: string,
): string {
  return other.profile_id ?? other.slug ?? other.name ?? fallback;
}

export function kindTone(kind: string): keyof ThemeColors {
  return kind === "order" ? "stepBlue" : "stepAmber";
}

function tunisDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d);
}

export type WhenLabel =
  | { kind: "time"; at: Date }
  | { kind: "yesterday" }
  | { kind: "weekday"; at: Date }
  | { kind: "date"; at: Date };

export function whenOf(iso: string, now: number): WhenLabel {
  const at = new Date(iso);
  if (tunisDay(at) === tunisDay(new Date(now))) return { kind: "time", at };
  if (tunisDay(at) === tunisDay(new Date(now - 86_400_000))) return { kind: "yesterday" };
  if (now - at.getTime() < 6 * 86_400_000) return { kind: "weekday", at };
  return { kind: "date", at };
}

export const GUARD_TONE = { block: "redText", warn: "warnText" } as const satisfies Record<
  Guard["tone"],
  keyof ThemeColors
>;

export function canSendDraft(
  draft: string,
  hasPhoto: boolean,
  labels: boolean,
  sending: boolean,
  closed = false,
): boolean {
  return (draft.trim().length > 0 || hasPhoto) && !labels && !sending && !closed;
}

export function isLabelRefusal(code: string): boolean {
  return (LABEL_ERRORS as readonly string[]).includes(code);
}

export type StreamRow =
  | { key: string; kind: "day"; at: string }
  | { key: string; kind: "event"; item: Extract<StreamItem, { type: "event" }> }
  | { key: string; kind: "message"; item: Extract<StreamItem, { type: "message" }> };

export function streamRows(items: StreamItem[]): StreamRow[] {
  return withDays(items).map((x, i) => {
    if (x.kind === "day") return { key: `d-${x.day}`, kind: "day", at: x.at };
    const item = x.item;
    if (item.type === "event")
      return { key: `e-${item.at}-${item.status}-${i}`, kind: "event", item };
    return { key: `m-${item.id}`, kind: "message", item };
  });
}

export function mergeStream(older: StreamItem[], latest: StreamItem[]): StreamItem[] {
  const seen = new Set<string>();
  const out: StreamItem[] = [];
  for (const item of [...older, ...latest]) {
    const key = item.type === "message" ? `m-${item.id}` : `e-${item.status}-${item.at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function disputeFrom(conv: { side: string; order?: { id: string } | null }): string {
  const order = conv.order ? `order=${encodeURIComponent(conv.order.id)}&` : "";
  return `${ROUTES.newClaim}?${order}about=${conv.side === "store" ? "buyer" : "store"}`;
}

export function orderLinkOf(side: string, orderId: string): string {
  return side === "store" ? storeOrderHref(orderId) : orderHref(orderId);
}

export const PHONE_MASKED = "+216 •• ••• •••";
export function contactPhone(raw: string | null | undefined): string {
  if (!raw) return PHONE_MASKED;
  return parseTunisianPhone(raw)?.display ?? raw;
}

export function composerHeight(contentHeight: number): number {
  return Math.max(44, Math.min(132, Math.ceil(contentHeight) + 20));
}

export function linesOf(text: string, perLine: number): number {
  return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

export function boxLines(draft: string, placeholder: string, perLine = 30): number {
  return linesOf(draft || placeholder, perLine);
}

export type ProductLinks =
  { side: "store"; sheet: string } | { side: "buyer"; order: string | null; see: string };

export function productLinks(
  p: { id: string; in_stock?: boolean | null; published?: boolean | null },
  store: boolean,
): ProductLinks {
  if (store) return { side: "store", sheet: `${dashboardHref("products")}?product=${p.id}` };
  return {
    side: "buyer",
    order: p.in_stock && p.published !== false ? productHref(p.id) : null,
    see: productHref(p.id),
  };
}
