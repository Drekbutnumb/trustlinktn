/**
 * The phone's pure helpers for the basket, the ordering steps and the orders (tested in
 * `__tests__/logic.test.ts`). The website's rules come synced (`./checkout/rules.ts`,
 * `./orders/rules.ts`); this only adds what the phone screens compute around them, the same way the
 * website's components do.
 */
import type { Basket, BasketGroup } from "./checkout/api";
import { STEPS as CHECKOUT_STEPS, type Step as CheckoutStep } from "./checkout/rules";
import { dayParts, groupOf, type Group, type OrderLike, type Sentence } from "./orders/rules";
import type { OrderTab } from "./data";

const DAY = 86_400_000;

/* ---------------------------------------------------------------- the basket and the steps */

/** The basket's group of one store (`?store=<profile id>`); as on the website, the first group when
 * that store has nothing left in the basket; null for an empty basket. */
export function pickGroup(basket: Basket | null, storeId: string | null | undefined): BasketGroup | null {
  if (!basket) return null;
  return basket.groups.find((g) => g.store.profile_id === storeId) ?? basket.groups[0] ?? null;
}

/** The step the ordering page opens on: the delivery once every line is complete, else the product. */
export function firstStep(group: BasketGroup | null): CheckoutStep {
  const ready = !!group && group.lines.every((l) => l.missing_options.length === 0 && l.in_stock);
  return ready ? "delivery" : "product";
}

/** The step after this one ("Continuer : ..."), or null on the last. */
export function nextStepOf(step: CheckoutStep): CheckoutStep | null {
  return CHECKOUT_STEPS[CHECKOUT_STEPS.indexOf(step) + 1] ?? null;
}

/** Modes the words know; another code reads as the carrier (the store's own mode list is data). */
export function modeKey(code: string): "carrier" | "own" | "pickup" {
  return code === "pickup" ? "pickup" : code === "own" ? "own" : "carrier";
}

/** A store paused or closed since the product went in the basket: nobody can order (ACC-8). */
export function storeOff(group: Pick<BasketGroup, "blocked">): boolean {
  return group.blocked === "store_paused" || group.blocked === "store_closed";
}

/** The group cannot be ordered now: one order at a time for a new buyer, or the store is off. */
export function groupBlocked(group: Pick<BasketGroup, "blocked">): boolean {
  return group.blocked === "first_order_pending" || storeOff(group);
}

/** Articles in a group (the quantities added up). */
export function articleCount(group: Pick<BasketGroup, "lines">): number {
  return group.lines.reduce((n, l) => n + l.quantity, 0);
}

/** The expected day of a delivery mode, from now (none when the store did not give its delay). */
export function expectedDay(now: number, delayDays: number | null | undefined): Date | null {
  return delayDays === null || delayDays === undefined ? null : new Date(now + delayDays * DAY);
}

/* ---------------------------------------------------------------- the orders */

interface OrderFacts {
  status: string;
  buyer_answer?: string | null;
  next_action?: string | null;
}

/** An order as the website's rules read it. */
export function likeOf(o: OrderFacts): OrderLike {
  return { status: o.status, received: o.buyer_answer === "received", nextAction: o.next_action ?? null };
}

interface ListedOrder extends OrderFacts {
  reference: string;
  total?: string | null;
  store?: { name?: string | null } | null;
  lines_summary?: { first_name?: string | null } | null;
}

/** "Mes commandes": the tab and the search (a product, a store's name or an order number). */
export function filterOrders<T extends ListedOrder>(rows: readonly T[], tab: OrderTab, q: string): T[] {
  const needle = q.trim().toLowerCase();
  return rows.filter(
    (o) =>
      (tab === "all" || groupOf(likeOf(o)) === tab) &&
      (!needle ||
        `${o.reference} ${o.store?.name ?? ""} ${o.lines_summary?.first_name ?? ""}`.toLowerCase().includes(needle)),
  );
}

/** How many orders a group holds. */
export function countIn(rows: readonly OrderFacts[], group: Group): number {
  return rows.filter((o) => groupOf(likeOf(o)) === group).length;
}

/** The cash to prepare for the delivery people (orders on their way). */
export function cashOnTheWay(rows: readonly ListedOrder[]): number {
  return rows.filter((o) => groupOf(likeOf(o)) === "onTheWay").reduce((sum, o) => sum + Number(o.total ?? 0), 0);
}

/** When each step happened (status -> ISO), and "received" when the buyer said so. */
export function timesOf(o: {
  steps?: readonly { status: string; at: string }[] | null;
  buyer_answer?: string | null;
  last_event?: { at: string } | null;
}): Record<string, string | null> {
  const times: Record<string, string | null> = {};
  for (const s of o.steps ?? []) times[s.status] = s.at;
  if (o.buyer_answer === "received") times.received = o.last_event?.at ?? null;
  return times;
}

/** Days from today to an expected day (0 = today), or null when unknown or past. */
export function daysUntil(iso: string | null | undefined, today: Date): number | null {
  const d = dayParts(iso);
  if (!d) return null;
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const n = Math.round((d.date.getTime() - base.getTime()) / DAY);
  return n < 0 ? null : n;
}

/** The day on the parcel label: its kicker (`orders.stub.<label>`), its tone, its date. */
export function stubOf(
  sentence: Sentence,
  expectedOn: string | null | undefined,
  receivedAt: string | null | undefined,
): { label: "delivered" | "arrives" | "received" | "expected"; tone: "warn" | "red" | "faint"; iso: string | null } {
  if (sentence === "delivered") return { label: "delivered", tone: "warn", iso: expectedOn ?? null };
  if (sentence === "shipped") return { label: "arrives", tone: "red", iso: expectedOn ?? null };
  if (sentence === "received") return { label: "received", tone: "faint", iso: receivedAt ?? expectedOn ?? null };
  return { label: "expected", tone: "faint", iso: expectedOn ?? null };
}

/** The status dot beside the reference (drawing orders-desktop), as a colour token. */
export function statusDot(status: string, received: boolean): "blue" | "amber" | "mint" | "faint" {
  if (status === "shipped" || status === "confirmed") return "blue";
  if (status === "delivered") return "amber";
  if (received || status === "received") return "mint";
  return "faint";
}

/** ISO days from tomorrow ("Je ne serai pas là", a store's other day), as the website counts them. */
export function nextDays(base: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) => new Date(base + (i + 1) * DAY).toISOString().slice(0, 10));
}

/** Hours left before an order cancels itself (the store's 24 h to confirm), never below 0. */
export function hoursLeft(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.ceil((at - now) / 3_600_000));
}

/** Two letters for a name's avatar ("Atelier Bois Sousse" -> "AB"). */
export function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "").slice(0, 2).toUpperCase();
}

/** "--tier-one" -> "tierOne" (a tier's colour token, as the theme names it). */
export function tokenKey(token: string): string {
  return token.replace(/^--/, "").replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
}

/** A relative photo URL from the API, made absolute for the phone. */
export function absoluteUrl(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  return /^(https?:|data:|blob:|file:)/.test(url) ? url : `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** A stable tint for a product without a photo (the website's ProductPhoto placeholder). */
const TINTS = ["Sable", "Terracotta", "Olive", "Ocean", "Prune", "Ardoise"] as const;
export function tintOf(seed: string): (typeof TINTS)[number] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}
