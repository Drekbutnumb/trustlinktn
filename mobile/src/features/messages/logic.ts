/**
 * The phone's own pure rules for Messages (tested in `__tests__/logic.test.ts`). The website's rules
 * (the rail, the days, the composer's hints `guardsOf`, the ready replies) come from `./web/rules`
 * (synced); here only what the website keeps inside its components: the row's time, the other
 * side's tint, the hints' colours and when "Envoyer" works, the stream as list rows, the report's
 * rules.
 */
import { dashboardHref, orderHref, productHref, ROUTES, storeOrderHref } from "@/lib/routes";
import { parseTunisianPhone } from "@/lib/scan";
import type { ThemeColors } from "@/theme";

import type { StreamItem } from "./web/api";
import { LABEL_ERRORS, withDays, type Guard } from "./web/rules";

/** The six store tints (tokens `tint<Name>` / `tint<Name>Deep`), as on the website. */
export const TINTS = ["Sable", "Terracotta", "Olive", "Ocean", "Prune", "Ardoise"] as const;
export type Tint = (typeof TINTS)[number];

/** The website's `tintOf`: the same seed keeps the same colour everywhere. */
export function tintOf(seed: string): Tint {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length]!;
}

/** The tint's two colour tokens (base, deep). */
export function tintTokens(seed: string): { base: keyof ThemeColors; deep: keyof ThemeColors } {
  const tint = tintOf(seed);
  return { base: `tint${tint}` as keyof ThemeColors, deep: `tint${tint}Deep` as keyof ThemeColors };
}

/** What seeds the other side's tint (website `partySeed`). */
export function partySeed(
  other: { profile_id?: string | null; slug?: string | null; name?: string | null },
  fallback: string,
): string {
  return other.profile_id ?? other.slug ?? other.name ?? fallback;
}

/** The kind's colour token: an order in blue, a question in amber (website `kindColor`). */
export function kindTone(kind: string): keyof ThemeColors {
  return kind === "order" ? "stepBlue" : "stepAmber";
}

/** The Tunisian day of a moment (YYYY-MM-DD). */
function tunisDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d);
}

/**
 * When the last message came, as the website's list says it: the time today, "hier", a weekday this
 * week, else the date.
 */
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

/**
 * The colour token of a composer's hint (the website's `GUARD_TONE`): a held-back word in red, a
 * warning in amber. The hints themselves are the website's `guardsOf` (`./web/rules`).
 */
export const GUARD_TONE = { block: "redText", warn: "warnText" } as const satisfies Record<
  Guard["tone"],
  keyof ThemeColors
>;

/**
 * "Envoyer" works with words or a photo, never with a label word, never twice at once, never in a
 * conversation the server said is closed (the website's `useComposer`).
 */
export function canSendDraft(
  draft: string,
  hasPhoto: boolean,
  labels: boolean,
  sending: boolean,
  closed = false,
): boolean {
  return (draft.trim().length > 0 || hasPhoto) && !labels && !sending && !closed;
}

/** The server held a message back for a label word (`accusation_not_allowed`, older `content_blocked`). */
export function isLabelRefusal(code: string): boolean {
  return (LABEL_ERRORS as readonly string[]).includes(code);
}

/** The conversation as list rows: a day chip before each Tunisian day, then events and messages. */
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

/** Older messages first, the newest last, no message twice (a poll and an older page may overlap). */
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

/**
 * "Ouvrir un litige" from a conversation: the claim window about the other side (the store files
 * about the buyer, the buyer about the store), with the order when there is one, so the claim
 * window reads it and fills the claim in (website Closed: `?order=<id>&about=...`).
 */
export function disputeFrom(conv: { side: string; order?: { id: string } | null }): string {
  const order = conv.order ? `order=${encodeURIComponent(conv.order.id)}&` : "";
  return `${ROUTES.newClaim}?${order}about=${conv.side === "store" ? "buyer" : "store"}`;
}

/** "Voir la commande" from the slip: the store's view of the order for the store (the one route
 * helper, `storeOrderHref`), the buyer's own page for the buyer. */
export function orderLinkOf(side: string, orderId: string): string {
  return side === "store" ? storeOrderHref(orderId) : orderHref(orderId);
}

/** The buyer's phone on the store's slip once shown: "+216 23 510 102", grouped like the order page's
 * (never the raw E.164); masked until "Afficher". */
export const PHONE_MASKED = "+216 •• ••• •••";
export function contactPhone(raw: string | null | undefined): string {
  if (!raw) return PHONE_MASKED;
  return parseTunisianPhone(raw)?.display ?? raw;
}

/** The text box grows with its words, between one line and six (website: 44 to 132 px). */
export function composerHeight(contentHeight: number): number {
  return Math.max(44, Math.min(132, Math.ceil(contentHeight) + 20));
}

/** How many lines a draft takes in a box of `perLine` characters (the browser preview sizes its box with it). */
export function linesOf(text: string, perLine: number): number {
  return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

/** The lines of the browser preview's box: the draft's, the placeholder's while it is empty (an
 * "Écrire au sujet de cette commande" on two lines is never cut in half). */
export function boxLines(draft: string, placeholder: string, perLine = 30): number {
  return linesOf(draft || placeholder, perLine);
}

/**
 * Where the context sheet's product box leads (website ContextColumn): the store opens the product's
 * sheet in "Ma boutique"; the buyer gets "Commander" (in stock and published only) and "Voir le
 * produit". The website's "Voir le produit" opens `/market?p=<id>`, its product window over the
 * feed; the phone's product window is its own page, `/products/[id]`, so both lead there.
 */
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
