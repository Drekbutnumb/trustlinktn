/**
 * The phone's pure helpers for the basket, the ordering steps and the orders (tested in
 * `__tests__/logic.test.ts`). The website's rules come synced (`./checkout/rules.ts`,
 * `./orders/rules.ts`); this only adds what the phone screens compute around them, the same way the
 * website's components do.
 */
import { dinars } from "@/lib/money";

import type { Basket, BasketGroup } from "./checkout/api";
import { STEPS as CHECKOUT_STEPS, type Step as CheckoutStep } from "./checkout/rules";
import { ORDER_CHIPS, ORDER_GROUPS, RECEIPT_STATES, type OrderChip, type OrderTab } from "./data";
import {
  dayParts,
  groupOf,
  progressOf,
  STEPS as ORDER_STEPS,
  type Group,
  type OrderLike,
  type Sentence,
  type Step as OrderStep,
} from "./orders/rules";

const DAY = 86_400_000;

/* ---------------------------------------------------------------- the basket and the steps */

/** The basket's group of one store (`?store=<profile id>`); as on the website, the first group when
 * that store has nothing left in the basket; null for an empty basket. */
export function pickGroup(
  basket: Basket | null,
  storeId: string | null | undefined,
): BasketGroup | null {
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

/** A delivery mode as the basket gives it (`modes`): whether it reaches the governorate. */
type ModeLike = { code: string; delivered: boolean | null };

/** A mode one can pick: a pick-up always; a delivery while no governorate is chosen, or when the
 * store delivers there (the card is greyed "Pas livré dans ce gouvernorat" otherwise). */
export function modeUsable(m: ModeLike, gov: string | null): boolean {
  return m.code === "pickup" || !gov || !!m.delivered;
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

/** "Ajouter un autre produit de <boutique>": the store's products one can still add (website
 * `addable`): not in this order yet, in stock, orderable. */
export function addableProducts<
  P extends { id: string; sold_out?: boolean | null; orderable?: boolean | null },
>(list: readonly P[], inOrder: readonly string[]): P[] {
  const already = new Set(inOrder);
  return list.filter((p) => !already.has(p.id) && !p.sold_out && p.orderable !== false);
}

/* ---------------------------------------------------------------- the orders */

interface OrderFacts {
  status: string;
  buyer_answer?: string | null;
  next_action?: string | null;
}

/**
 * Where an order stands on the list's compact route, said without ambiguity: the last step done
 * ("Passée") and the one awaited next ("Confirmée"). The website's line writes all five labels with
 * the current one circled; the phone has room for one line only, and "Confirmée · en cours" alone
 * read as already confirmed. Received: home (`next` null). Ended (cancelled, returned...): null.
 */
export function routeNow(o: OrderLike): { done: OrderStep | null; next: OrderStep | null } | null {
  const p = progressOf(o);
  if (p.ended) return null;
  if (p.current < 0) return { done: ORDER_STEPS[ORDER_STEPS.length - 1], next: null };
  return { done: p.current > 0 ? ORDER_STEPS[p.current - 1] : null, next: ORDER_STEPS[p.current] };
}

/** An order as the website's rules read it. */
export function likeOf(o: OrderFacts): OrderLike {
  return {
    status: o.status,
    received: o.buyer_answer === "received",
    nextAction: o.next_action ?? null,
  };
}

/** "Mes commandes" as sections: on "Toutes" the orders grouped (à vous, en attente, en route,
 * terminées: the API's own groups, `groupOf`); a
 * group's tab shows the server's rows for that tab in one section, so a row never lands in another
 * group's section (website choice). Empty sections are left out. */
export function sectionsOf<T extends OrderFacts>(
  rows: readonly T[],
  tab: OrderTab,
): { key: Group; data: T[] }[] {
  const out =
    tab === "all"
      ? ORDER_GROUPS.map((g) => ({ key: g, data: rows.filter((o) => groupOf(likeOf(o)) === g) }))
      : [{ key: tab, data: [...rows] }];
  return out.filter((s) => s.data.length > 0);
}

/**
 * "Mes commandes"' facts as chips, zero-aware: a 0 is never shown next to words that say there is
 * something ("À vous · 0 · une réponse de votre part"); it reads "Rien à répondre" instead.
 * `value` is null while the summary is not known yet; `hot` = something waits for the reader.
 */
export function factChips(
  summary: {
    to_do: number;
    waiting: number;
    on_the_way: number;
    to_pay_on_delivery: string | number;
  } | null,
): { key: OrderChip; value: number | null; zero: boolean; hot: boolean }[] {
  const values: Record<OrderChip, number | null> = summary
    ? {
        toYou: summary.to_do,
        waiting: summary.waiting,
        onTheWay: summary.on_the_way,
        cash: dinars(summary.to_pay_on_delivery) ?? 0,
      }
    : { toYou: null, waiting: null, onTheWay: null, cash: null };
  return ORDER_CHIPS.map((key) => {
    const value = values[key];
    return { key, value, zero: value === 0, hot: key === "toYou" && (value ?? 0) > 0 };
  });
}

/** The card that leads the list (the next parcel, drawn bigger): the first row of the first
 * section, unless it is already finished. */
export function isHero(sectionIndex: number, index: number, group: Group): boolean {
  return sectionIndex === 0 && index === 0 && group !== "done";
}

/** "Voir plus": the older page under the rows shown, without an order twice. */
export function appendOlder<T extends { id: string }>(rows: readonly T[], next: readonly T[]): T[] {
  const seen = new Set(rows.map((r) => r.id));
  return [...rows, ...next.filter((n) => !seen.has(n.id))];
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
): {
  label: "delivered" | "arrives" | "received" | "expected";
  tone: "warn" | "red" | "faint";
  iso: string | null;
} {
  if (sentence === "delivered")
    return { label: "delivered", tone: "warn", iso: expectedOn ?? null };
  if (sentence === "shipped") return { label: "arrives", tone: "red", iso: expectedOn ?? null };
  if (sentence === "received")
    return { label: "received", tone: "faint", iso: receivedAt ?? expectedOn ?? null };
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
  return Array.from({ length: count }, (_, i) =>
    new Date(base + (i + 1) * DAY).toISOString().slice(0, 10),
  );
}

/** "14 h", "2 h 05 min", "35 min" (words `orders.left.<key>`, website `useLeftWords`). */
export function leftWordsOf(left: { hours: number; minutes: number }): {
  key: "h" | "m" | "hm";
  values: { h?: number; m?: number | string };
} {
  if (left.hours === 0) return { key: "m", values: { m: left.minutes } };
  if (left.minutes === 0) return { key: "h", values: { h: left.hours } };
  return { key: "hm", values: { h: left.hours, m: String(left.minutes).padStart(2, "0") } };
}

/** The store can issue the numbered receipt of a confirmed, shipped or delivered order. */
export function receiptIssuable(status: string): boolean {
  return (RECEIPT_STATES as readonly string[]).includes(status);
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
