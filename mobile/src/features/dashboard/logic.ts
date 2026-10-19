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

export function tokenOfVar(
  value: string,
  fallback: keyof ThemeColors = "muted",
): keyof ThemeColors {
  const m = /^var\(--([a-z0-9-]+)\)$/.exec(value.trim());
  if (!m) return fallback;
  return m[1].replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

export function taskTone(kind: string): keyof ThemeColors {
  if (kind === "order_to_confirm" || kind === "dispute_to_answer") return "redText";
  if (kind === "order_finished") return "green";
  return "muted";
}

export function groupTone(group: string): keyof ThemeColors {
  return group === "tonight" ? "redText" : group === "tomorrow" ? "muted" : "faint";
}

export function columnTone(column: BoardColumn): keyof ThemeColors {
  if (column === "to_confirm" || column === "to_prepare") return "redText";
  if (column === "done") return "green";
  return "faint";
}

export function activeFilters(source: string, governorate: string | null): number {
  return (source !== "all" ? 1 : 0) + (governorate ? 1 : 0);
}

export function lineTone(tone: CardLine["tone"]): keyof ThemeColors {
  return tone === "warn" ? "text" : "muted";
}

export function tabHref(tab: DashTabId): string {
  return tab === "today" ? "/dashboard" : dashboardHref(tab);
}

export function productEditorHref(id: string): string {
  return `${dashboardHref("products")}?product=${encodeURIComponent(id)}`;
}

export function shareInCommunityHref(productId: string): string {
  return `${ROUTES.communities}?share=${encodeURIComponent(productId)}`;
}

export { storeOrderHref };

export function buyerTag(o: {
  buyer?: { nickname?: string | null } | null;
  buyer_phone_tail?: string | null;
}): string {
  if (o.buyer?.nickname) return ` · @${o.buyer.nickname}`;
  return o.buyer_phone_tail ? ` · …${o.buyer_phone_tail}` : "";
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}

export function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  const o = (value ?? {}) as { text?: unknown };
  return typeof o.text === "string" ? o.text : "";
}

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

export function taskHref(task: Task): string {
  if (task.kind === "dispute_to_answer" && task.claim) return disputeHref(task.claim.id);
  if (task.kind === "question" && task.question) return productEditorHref(task.question.product.id);
  if (task.kind === "low_stock" && task.product) return productEditorHref(task.product.id);
  if (task.kind === "review_to_answer") return `${dashboardHref("reputation")}?sub=reviews`;
  if (task.order) return orderHref(task.order.id);
  return dashboardHref("orders");
}

export function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

export function deltaKey(
  today: number,
  yesterday: number,
): { key: "more" | "less" | "same"; n: number } {
  const d = today - yesterday;
  return d > 0 ? { key: "more", n: d } : d < 0 ? { key: "less", n: -d } : { key: "same", n: 0 };
}

export function barHeight(orders: number, most: number, max = 52): number {
  return Math.max(4, Math.round((orders / Math.max(1, most)) * max));
}

export type CardLine =
  | { key: "whatsappSent" | "photoKept" | "toHand" | "awaitBuyer"; tone: "warn" | "ok" | "" }
  | { key: "confirmBy"; at: string; tone: "warn" }
  | { key: "expected"; day: string; tone: "" }
  | { key: "tracking"; text: string; tone: "" };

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

export function doneState(w: BoardItem["went_well"]): "both" | "one" | "toSay" | "toSayNow" {
  if (w?.buyer === true && w?.store === true) return "both";
  if (w?.buyer != null || w?.store != null) return "one";
  return w?.auto_on ? "toSay" : "toSayNow";
}

export function carrierTakes(o: Pick<BoardItem, "status" | "actions" | "next_action">): boolean {
  return o.status === "confirmed" && boardMove("to_prepare", o)?.action === "ship";
}

export function bulkOf(items: BoardItem[], picked: readonly string[]) {
  const sel = items.filter((o) => picked.includes(o.id));
  return {
    sel,
    canConfirm: sel.filter((o) => o.next_action === "confirm" && o.source === "market"),
    canShip: sel.filter(carrierTakes),
  };
}

export function moveButton(move: BoardMove): {
  label: "confirm" | "ship" | "handOver";
  testID: "board-confirm" | "board-ship" | "board-hand-over";
} {
  if (move.action === "delivered") return { label: "handOver", testID: "board-hand-over" };
  if (move.action === "ship") return { label: "ship", testID: "board-ship" };
  return { label: "confirm", testID: "board-confirm" };
}

export function pagedRows<T extends { id: string }>(first: readonly T[], extra: readonly T[]): T[] {
  const seen = new Set(first.map((o) => o.id));
  return [...first, ...extra.filter((o) => !seen.has(o.id))];
}

export function claimStateOf(code: string): (typeof CLAIM_STATES)[number] | null {
  return (CLAIM_STATES as readonly string[]).includes(code)
    ? (code as (typeof CLAIM_STATES)[number])
    : null;
}

export function reportMonth(month: string): Date {
  return new Date(`${month}-01T12:00:00`);
}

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

export function phoneOk(phone: string): boolean {
  return phone.replace(/\D/g, "").length >= 8;
}

export function labelText(orders: BoardItem[], cash: (total: string) => string): string {
  return orders
    .map((o) =>
      [o.reference, o.lines_summary?.first_name ?? "", o.city ?? "", cash(o.total)]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
}

export function cellLabel(options: Record<string, string>): string {
  return Object.values(options).join(" / ") || "—";
}

export function receptionCells(
  cells: readonly { options: Record<string, string> }[],
  typed: Record<number, string>,
): { options: Record<string, string>; quantity: number }[] {
  return cells
    .map((c, i) => ({ options: c.options, quantity: Number(typed[i] ?? 0) }))
    .filter((c) => Number.isFinite(c.quantity) && c.quantity > 0);
}

export function digits(value: string): string {
  return value.replace(/\D/g, "");
}

export type ProductState =
  "draft" | "review" | "scheduled" | "published" | "paused" | "refused" | "soldOut";

export function stateOf(row: Pick<ProductRow, "status" | "sold_out">): ProductState {
  if (row.status === "published" && row.sold_out) return "soldOut";
  const s = row.status as ProductState;
  return ["draft", "review", "scheduled", "published", "paused", "refused"].includes(s)
    ? s
    : "draft";
}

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

export function newProductHref(fill: { name: string; hashtags: readonly string[] }): string {
  return (
    `${dashboardHref("products")}?product=new&name=${encodeURIComponent(fill.name)}` +
    `&tags=${encodeURIComponent(fill.hashtags.join(","))}`
  );
}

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

export const SWITCHABLE: readonly string[] = ["published", "paused"];

export function toggled(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function bulkReport(done: number, all: number): { done: number; failed: number } {
  return { done, failed: Math.max(0, all - done) };
}

export function visibleGroups<G extends { tasks: readonly { key: string }[] }>(
  groups: readonly G[],
  waiting: ReadonlySet<string>,
): G[] {
  return groups
    .map((g) => ({ ...g, tasks: g.tasks.filter((x) => !waiting.has(x.key)) }))
    .filter((g) => g.tasks.length);
}

export function urgentNow<T extends { key: string }>(
  first: T | null | undefined,
  groups: readonly { tasks: readonly T[] }[],
  waiting: ReadonlySet<string>,
): T | null {
  if (!first) return null;
  if (!waiting.has(first.key)) return first;
  return groups[0]?.tasks[0] ?? null;
}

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

export function tagFrom(input: string, list: readonly string[], max: number): string | null {
  const v = input.trim().replace(/^#+/, "");
  if (!v || list.length >= max || list.includes(v)) return null;
  return v;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/;

export function promoEndsOf(day: string): string | null {
  const m = DAY.exec(day.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return `${m[1]}-${m[2]}-${m[3]}T23:59:00Z`;
}

export function releaseIso(text: string): string | null {
  const m = DAY_TIME.exec(text.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = [+m[1], +m[2] - 1, +m[3], +m[4], +m[5]];
  if (h > 23 || mi > 59) return null;
  const date = new Date(y, mo, d, h, mi);
  if (date.getMonth() !== mo || date.getDate() !== d) return null;
  return date.toISOString();
}

export const RELEASE_STEP = 15;
export const RELEASE_MAX_DAYS = 365;

export function releaseBounds(now: Date, maxDays: number): { min: string; max: string } {
  return {
    min: localDateTime(new Date(now.getTime() + 60_000)),
    max: localDateTime(new Date(now.getTime() + maxDays * 86_400_000)),
  };
}

export function releaseTextOf(value: string): string {
  return value.replace("T", " ");
}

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

export function promoQuick(today: string): { key: "today" | "tomorrow" | "inWeek"; day: string }[] {
  return [
    { key: "today", day: today },
    { key: "tomorrow", day: addDays(today, 1) },
    { key: "inWeek", day: addDays(today, 7) },
  ];
}

export function releaseQuick(today: string): { key: "today" | "tomorrow"; day: string }[] {
  return [
    { key: "today", day: today },
    { key: "tomorrow", day: addDays(today, 1) },
  ];
}

export function priceText(value: string): string | null {
  const v = value.replace(",", ".").replace(/[^\d.]/g, "");
  return v === "" ? null : v;
}

export function photoSlots<T>(photos: readonly T[], slots = 5): (T | null)[] {
  return Array.from({ length: slots }, (_, i) => photos[i] ?? null);
}
