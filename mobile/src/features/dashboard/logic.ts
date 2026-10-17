/**
 * "Ma boutique" on the phone: the pure rules of its screens (tested in `__tests__/logic.test.ts`).
 * The website keeps the same rules inside its components (frontend/src/features/dashboard,
 * orders/components/StoreOrdersBoard.tsx, catalogue/components); here they are plain functions so the
 * screens stay thin.
 */
import { addDays, localDateTime } from "@/components/ui/calendar";
import { dashboardHref, disputeHref, orderHref, ROUTES, storeOrderHref } from "@/lib/routes";
import { formatDinars } from "@/lib/money";
import type { ThemeColors } from "@/theme";

import type { Product, ProductPatch, ProductRow } from "./catalogue/api";
import type { BoardItem } from "./orders/api";
import { CLAIM_STATES, type BoardColumn } from "./orders/data";
import { boardMove, type BoardMove } from "./orders/rules";
import type { DashTabId } from "./shell/dashboard/data";
import type { Task } from "./web/api";

/* ---------------------------------------------------------------- colours and links */

/** The website's colour of a list item (`"var(--red-text)"`) as a theme token (`redText`). */
export function tokenOfVar(
  value: string,
  fallback: keyof ThemeColors = "muted",
): keyof ThemeColors {
  const m = /^var\(--([a-z0-9-]+)\)$/.exec(value.trim());
  if (!m) return fallback;
  return m[1].replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

/*
 * The phone keeps one accent. The four colour groups of the tabs stay on the tab strip (its icon,
 * its underline, the job line's dot, the section switch); everywhere else: red for what waits on
 * the store now, green only for what is finished, the rest neutral (the website's amber and blue
 * lists stay on the website).
 */

/** The colour of a task of "Aujourd'hui" (its icon and its kicker). */
export function taskTone(kind: string): keyof ThemeColors {
  if (kind === "order_to_confirm" || kind === "dispute_to_answer") return "redText";
  if (kind === "order_finished") return "green";
  return "muted";
}

/** The colour of a group of the queue: before tonight in red, the others neutral. */
export function groupTone(group: string): keyof ThemeColors {
  return group === "tonight" ? "redText" : group === "tomorrow" ? "muted" : "faint";
}

/** The dot of a column of the board: red while the store has to act, green once finished. */
export function columnTone(column: BoardColumn): keyof ThemeColors {
  if (column === "to_confirm" || column === "to_prepare") return "redText";
  if (column === "done") return "green";
  return "faint";
}

/** How many of the board's filters are on ("Filtres · n"): where the orders came from, the
 * governorate. */
export function activeFilters(source: string, governorate: string | null): number {
  return (source !== "all" ? 1 : 0) + (governorate ? 1 : 0);
}

/** The small line under a card: a deadline in the text colour (bold), the rest muted. */
export function lineTone(tone: CardLine["tone"]): keyof ThemeColors {
  return tone === "warn" ? "text" : "muted";
}

/** Where a tab of "Ma boutique" lives on the phone: Aujourd'hui is the dashboard's first page. */
export function tabHref(tab: DashTabId): string {
  return tab === "today" ? "/dashboard" : dashboardHref(tab);
}

/** The product window over "Ma boutique › Produits" (`?product=new|<id>`, as on the website). */
export function productEditorHref(id: string): string {
  return `${dashboardHref("products")}?product=${encodeURIComponent(id)}`;
}

/**
 * "Partager dans une communauté": the Communautés tab, whose composer opens with the product
 * (`?share=<id>`; the website's link goes to its home's community feed, which the phone's Accueil
 * does not have).
 */
export function shareInCommunityHref(productId: string): string {
  return `${ROUTES.communities}?share=${encodeURIComponent(productId)}`;
}

/** One order as its store sees it (the order page with `?as=store`): the one route helper. */
export { storeOrderHref };

/**
 * Who an order is from, after its reference on the store's list ("ORD-… · Marché · @amira"): the
 * buyer's nickname, or for an order typed in the order book (no account named here) the last 3
 * digits of the number typed (" · …103", `buyer_phone_tail`, as on the board); nothing when neither.
 */
export function buyerTag(o: {
  buyer?: { nickname?: string | null } | null;
  buyer_phone_tail?: string | null;
}): string {
  if (o.buyer?.nickname) return ` · @${o.buyer.nickname}`;
  return o.buyer_phone_tail ? ` · …${o.buyer_phone_tail}` : "";
}

/** "CS" for "Chic Store" (the store chip's round badge). */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** A name the API sends as a string or as `{fr, ar, en}`. */
export function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}

/** A masked public title (`{text, masks}`) or a plain string. */
export function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  const o = (value ?? {}) as { text?: unknown };
  return typeof o.text === "string" ? o.text : "";
}

/* ---------------------------------------------------------------- Aujourd'hui */

/** The words of a task (its kind's title and line), also used for "La plus pressée". */
export function taskValues(task: Task, locale: string) {
  const o = task.order;
  return {
    reference: o?.reference ?? task.review?.order_reference ?? "",
    product: o?.first_product?.name ?? task.product?.name ?? task.question?.product.name ?? "",
    total: o ? formatDinars(o.total, locale) : "",
    governorate: nameOf(o?.governorate?.name, locale),
    case_number: task.claim?.case_number ?? "",
    title: textOf(task.claim?.title),
    author: task.question?.author_nickname ?? "",
    text: task.question?.text ?? task.review?.text ?? "",
    left: task.product?.stock_left ?? 0,
    days: task.product?.days_left ?? 0,
  };
}

/** Where a task is done (the website's `href` of its row). */
export function taskHref(task: Task): string {
  if (task.kind === "dispute_to_answer" && task.claim) return disputeHref(task.claim.id);
  if (task.kind === "question" && task.question) return productEditorHref(task.question.product.id);
  if (task.kind === "low_stock" && task.product) return productEditorHref(task.product.id);
  if (task.kind === "review_to_answer") return `${dashboardHref("reputation")}?sub=reviews`;
  if (task.order) return orderHref(task.order.id);
  return dashboardHref("orders");
}

/** The same calendar day (a deadline today shows its hour only). */
export function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/** The orders-today tile's line: more / less / as many as yesterday at this hour. */
export function deltaKey(
  today: number,
  yesterday: number,
): { key: "more" | "less" | "same"; n: number } {
  const d = today - yesterday;
  return d > 0 ? { key: "more", n: d } : d < 0 ? { key: "less", n: -d } : { key: "same", n: 0 };
}

/** A bar of "7 derniers jours": its height in px (4 at least, 52 for the busiest day). */
export function barHeight(orders: number, most: number, max = 52): number {
  return Math.max(4, Math.round((orders / Math.max(1, most)) * max));
}

/* ---------------------------------------------------------------- Commandes */

export type CardLine =
  | { key: "whatsappSent" | "photoKept" | "toHand" | "awaitBuyer"; tone: "warn" | "ok" | "" }
  | { key: "confirmBy"; at: string; tone: "warn" }
  | { key: "expected"; day: string; tone: "" }
  | { key: "tracking"; text: string; tone: "" };

/** The small line under a card of the board, by column (the website's `line`). */
export function cardLine(o: BoardItem, column: BoardColumn): CardLine | null {
  const book = o.source !== "market";
  if (column === "to_confirm")
    return book
      ? { key: "whatsappSent", tone: "warn" }
      : o.confirm_by
        ? { key: "confirmBy", at: o.confirm_by, tone: "warn" }
        : null;
  if (column === "to_prepare")
    return o.parcel_photo ? { key: "photoKept", tone: "ok" } : { key: "toHand", tone: "" };
  if (column === "with_carrier")
    return o.expected_on
      ? { key: "expected", day: o.expected_on, tone: "" }
      : o.tracking_number
        ? { key: "tracking", text: o.tracking_number, tone: "" }
        : null;
  if (column === "awaiting_buyer") return { key: "awaitBuyer", tone: "" };
  return null;
}

/** "Terminées": how it went, said by both sides, by one, or still to say. */
export function doneState(w: BoardItem["went_well"]): "both" | "one" | "toSay" | "toSayNow" {
  if (w?.buyer === true && w?.store === true) return "both";
  if (w?.buyer != null || w?.store != null) return "one";
  return w?.auto_on ? "toSay" : "toSayNow";
}

/**
 * A carrier takes this confirmed order (the website's rule, `boardMove`): a pickup or the store's
 * own delivery is handed over in person, never shipped.
 */
export function carrierTakes(o: Pick<BoardItem, "status" | "actions" | "next_action">): boolean {
  return o.status === "confirmed" && boardMove("to_prepare", o)?.action === "ship";
}

/**
 * The bulk bar: what the picked cards allow (confirm a Marché order; "Créer les expéditions" only
 * for what a carrier takes, as on the website).
 */
export function bulkOf(items: BoardItem[], picked: readonly string[]) {
  const sel = items.filter((o) => picked.includes(o.id));
  return {
    sel,
    canConfirm: sel.filter((o) => o.next_action === "confirm" && o.source === "market"),
    canShip: sel.filter(carrierTakes),
  };
}

/** A card's next move as its button says it: the website's words (`orders.board.card.*`) and test
 * ids. */
export function moveButton(move: BoardMove): {
  label: "confirm" | "ship" | "handOver";
  testID: "board-confirm" | "board-ship" | "board-hand-over";
} {
  if (move.action === "delivered") return { label: "handOver", testID: "board-hand-over" };
  if (move.action === "ship") return { label: "ship", testID: "board-ship" };
  return { label: "confirm", testID: "board-confirm" };
}

/** "Tout le carnet": the first page, then the next ones ("Voir plus"), each order once. */
export function pagedRows<T extends { id: string }>(first: readonly T[], extra: readonly T[]): T[] {
  const seen = new Set(first.map((o) => o.id));
  return [...first, ...extra.filter((o) => !seen.has(o.id))];
}

/** Where a reviewed claim of a buyer report stands, as a known state (its words in
 * `orders.board.new.report.status.*`), or null: an unknown code shows itself. */
export function claimStateOf(code: string): (typeof CLAIM_STATES)[number] | null {
  return (CLAIM_STATES as readonly string[]).includes(code)
    ? (code as (typeof CLAIM_STATES)[number])
    : null;
}

/** The month of a buyer report's row ("2026-09") as a date at noon (never the day before). */
export function reportMonth(month: string): Date {
  return new Date(`${month}-01T12:00:00`);
}

/** The moves a store may make on one order now, from the server's `actions` (its rules). */
export const STORE_MOVES = [
  "confirm",
  "decline",
  "ship",
  "delivered",
  "not_picked_up",
  "cancel",
  "returned",
  "refused",
  "went_well",
] as const;
export type StoreMove = (typeof STORE_MOVES)[number];

export function movesOf(o: { actions?: readonly string[] | null }): StoreMove[] {
  const known = new Set<string>(STORE_MOVES);
  return (o.actions ?? []).filter((a): a is StoreMove => known.has(a));
}

/** "Commande hors Marché": a number long enough to send the WhatsApp confirmation. */
export function phoneOk(phone: string): boolean {
  return phone.replace(/\D/g, "").length >= 8;
}

/** A packing label as text (the website prints it): reference, product, city, cash to collect.
 * No phone and no address (they are seen inside the order, logged). */
export function labelText(orders: BoardItem[], cash: (total: string) => string): string {
  return orders
    .map((o) =>
      [o.reference, o.lines_summary?.first_name ?? "", o.city ?? "", cash(o.total)]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
}

/* ---------------------------------------------------------------- Stock */

/** A cell of the stock grid ("Beige / M"), or a dash for a product without options. */
export function cellLabel(options: Record<string, string>): string {
  return Object.values(options).join(" / ") || "—";
}

/** The reception to send: the cells with a quantity typed (digits only). */
export function receptionCells(
  cells: readonly { options: Record<string, string> }[],
  typed: Record<number, string>,
): { options: Record<string, string>; quantity: number }[] {
  return cells
    .map((c, i) => ({ options: c.options, quantity: Number(typed[i] ?? 0) }))
    .filter((c) => Number.isFinite(c.quantity) && c.quantity > 0);
}

/** Digits only (a quantity, a stock). */
export function digits(value: string): string {
  return value.replace(/\D/g, "");
}

/* ---------------------------------------------------------------- Produits */

export type ProductState =
  "draft" | "review" | "scheduled" | "published" | "paused" | "refused" | "soldOut";

/** A catalogue card's state (an online product without stock reads "Épuisé"). */
export function stateOf(row: Pick<ProductRow, "status" | "sold_out">): ProductState {
  if (row.status === "published" && row.sold_out) return "soldOut";
  const s = row.status as ProductState;
  return ["draft", "review", "scheduled", "published", "paused", "refused"].includes(s)
    ? s
    : "draft";
}

/** The editor's fields from a product (what the PATCH sends back). */
export function formOf(p: Product): ProductPatch {
  return {
    name: p.name,
    description: p.description,
    category_code: p.category_code,
    type_code: p.type_code,
    price: p.price,
    promo_price: p.promo_price,
    promo_ends_at: p.promo_ends_at,
    condition_code: p.condition_code,
    warranty_months: p.warranty_months,
    warranty_by: p.warranty_by as ProductPatch["warranty_by"],
    parcel_size_code: p.parcel_size_code,
    facts: p.facts,
    free_option: p.free_option ?? null,
    extra_lines: p.extra_lines,
    size_guide: p.size_guide ?? null,
    hashtags: p.hashtags,
    excluded_governorates: p.excluded_governorates,
    preparation_code: p.preparation_code,
    free_delivery: p.free_delivery,
    exchange: p.exchange,
    own_delivery: p.own_delivery,
    shop_pickup: p.shop_pickup,
  };
}

/* ---------------------------------------------------------------- Produits: holes 2026-10-16 */

/**
 * "Créer ce produit" (Marché › La demande): the product window on a new draft with the search's
 * words (`?product=new&name=&tags=`, the website's link; the words come from `prefillOf`).
 */
export function newProductHref(fill: { name: string; hashtags: readonly string[] }): string {
  return (
    `${dashboardHref("products")}?product=new&name=${encodeURIComponent(fill.name)}` +
    `&tags=${encodeURIComponent(fill.hashtags.join(","))}`
  );
}

/** What a new product starts with when the address carries `name` / `tags` (else nothing). */
export function prefillFromParams(
  editing: string | null,
  name: string | null | undefined,
  tags: string | null | undefined,
): { name?: string; hashtags?: string[] } | undefined {
  if (editing !== "new" || !(name || tags)) return undefined;
  return {
    name: name || undefined,
    hashtags: (tags ?? "").split(",").filter(Boolean),
  };
}

/** The fields a prefilled new product is saved with at once (only the words given). */
export function givenFields(
  id: string,
  prefill: { name?: string; hashtags?: string[] } | undefined,
): ProductPatch {
  if (id !== "new" || !prefill) return {};
  return {
    ...(prefill.name ? { name: prefill.name } : {}),
    ...(prefill.hashtags?.length ? { hashtags: prefill.hashtags } : {}),
  };
}

/** The products whose switch "en vente" can flip (pause / resume over the existing routes). */
export const SWITCHABLE: readonly string[] = ["published", "paused"];

/** The ids ticked for the bulk bar, with one added or taken out. */
export function toggled(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The bulk bar's report: how many changed, how many could not (each part only when not 0). */
export function bulkReport(done: number, all: number): { done: number; failed: number } {
  return { done, failed: Math.max(0, all - done) };
}

/* ---------------------------------------------------------------- Aujourd'hui: holes 2026-10-16 */

/** The queue without the tasks whose action waits for its "Annuler" time (shown done already). */
export function visibleGroups<G extends { tasks: readonly { key: string }[] }>(
  groups: readonly G[],
  waiting: ReadonlySet<string>,
): G[] {
  return groups
    .map((g) => ({ ...g, tasks: g.tasks.filter((x) => !waiting.has(x.key)) }))
    .filter((g) => g.tasks.length);
}

/**
 * "La plus pressée : …": the glance's most urgent task, unless it was just done and waits for its
 * "Annuler" time (gone from the queue, so gone from the headline too): then the first task still in
 * the queue (`visibleGroups`, the server's order: tonight, tomorrow, later), or none.
 */
export function urgentNow<T extends { key: string }>(
  first: T | null | undefined,
  groups: readonly { tasks: readonly T[] }[],
  waiting: ReadonlySet<string>,
): T | null {
  if (!first) return null;
  if (!waiting.has(first.key)) return first;
  return groups[0]?.tasks[0] ?? null;
}

/**
 * "Ce que le public voit": the public disputes (all, resolved with the buyer, still open) and how
 * many wait for the store's answer, as the store's page says them (never a score).
 */
export function publicSide(rep: {
  public?: { facts?: unknown } | null;
  disputes?: readonly { answered?: boolean | null }[] | null;
}): { all: number; resolved: number; open: number; toAnswer: number } {
  const d = (
    (rep.public?.facts ?? {}) as {
      disputes?: { public: number; answered: number; resolved: number };
    }
  ).disputes ?? { public: 0, answered: 0, resolved: 0 };
  return {
    all: d.public,
    resolved: d.resolved,
    open: Math.max(0, d.public - d.resolved),
    toAnswer: (rep.disputes ?? []).filter((x) => !x.answered).length,
  };
}

export function unique(values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))];
}

/** A hashtag typed in the editor, or null when it cannot be added (empty, a double, the list full). */
export function tagFrom(input: string, list: readonly string[], max: number): string | null {
  const v = input.trim().replace(/^#+/, "");
  if (!v || list.length >= max || list.includes(v)) return null;
  return v;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/;

/** The promotion's last day ("2026-10-31") as the website sends it (that day, 23:59 UTC). */
export function promoEndsOf(day: string): string | null {
  const m = DAY.exec(day.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return `${m[1]}-${m[2]}-${m[3]}T23:59:00Z`;
}

/** A scheduled release typed as "2026-10-20 14:30" (the phone's local time) as an ISO instant. */
export function releaseIso(text: string): string | null {
  const m = DAY_TIME.exec(text.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = [+m[1], +m[2] - 1, +m[3], +m[4], +m[5]];
  if (h > 23 || mi > 59) return null;
  const date = new Date(y, mo, d, h, mi);
  if (date.getMonth() !== mo || date.getDate() !== d) return null;
  return date.toISOString();
}

/** The minutes of the release time sheet (00, 15, 30, 45). */
export const RELEASE_STEP = 15;
/** How far ahead a release may be scheduled (the API's rule; `limits.release_max_days` if sent). */
export const RELEASE_MAX_DAYS = 365;

/**
 * The moments the release sheet allows, on the phone's clock: from the next minute (the API wants
 * a release ahead) to `maxDays` days ahead.
 */
export function releaseBounds(now: Date, maxDays: number): { min: string; max: string } {
  return {
    min: localDateTime(new Date(now.getTime() + 60_000)),
    max: localDateTime(new Date(now.getTime() + maxDays * 86_400_000)),
  };
}

/** A moment picked in the sheet (`2026-10-20T14:30`) as the release field writes it. */
export function releaseTextOf(value: string): string {
  return value.replace("T", " ");
}

/**
 * The scheduled release, or why it cannot be sent: nothing picked or a moment already past
 * ("pick"), or a date typed the wrong way ("bad").
 */
export function releaseCheck(
  text: string,
  now: Date,
): { at: string; problem: null } | { at: null; problem: "pick" | "bad" } {
  if (!text.trim()) return { at: null, problem: "pick" };
  const at = releaseIso(text);
  if (!at) return { at: null, problem: "bad" };
  if (new Date(at).getTime() <= now.getTime()) return { at: null, problem: "pick" };
  return { at, problem: null };
}

/** The promotion's quick picks: today, tomorrow, in 7 days. */
export function promoQuick(today: string): { key: "today" | "tomorrow" | "inWeek"; day: string }[] {
  return [
    { key: "today", day: today },
    { key: "tomorrow", day: addDays(today, 1) },
    { key: "inWeek", day: addDays(today, 7) },
  ];
}

/** The release's quick picks: today, tomorrow (the time comes next). */
export function releaseQuick(today: string): { key: "today" | "tomorrow"; day: string }[] {
  return [
    { key: "today", day: today },
    { key: "tomorrow", day: addDays(today, 1) },
  ];
}

/** A number typed in a price field ("89,5" on a French keyboard) as the API takes it. */
export function priceText(value: string): string | null {
  const v = value.replace(",", ".").replace(/[^\d.]/g, "");
  return v === "" ? null : v;
}

/** The photo slots of the editor: the photos first, then the empty slots (5 in all). */
export function photoSlots<T>(photos: readonly T[], slots = 5): (T | null)[] {
  return Array.from({ length: slots }, (_, i) => photos[i] ?? null);
}
