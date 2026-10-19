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

export function pickGroup(
  basket: Basket | null,
  storeId: string | null | undefined,
): BasketGroup | null {
  if (!basket) return null;
  return basket.groups.find((g) => g.store.profile_id === storeId) ?? basket.groups[0] ?? null;
}

export function firstStep(group: BasketGroup | null): CheckoutStep {
  const ready = !!group && group.lines.every((l) => l.missing_options.length === 0 && l.in_stock);
  return ready ? "delivery" : "product";
}

export function nextStepOf(step: CheckoutStep): CheckoutStep | null {
  return CHECKOUT_STEPS[CHECKOUT_STEPS.indexOf(step) + 1] ?? null;
}

type ModeLike = { code: string; delivered: boolean | null };

export function modeUsable(m: ModeLike, gov: string | null): boolean {
  return m.code === "pickup" || !gov || !!m.delivered;
}

export function modeKey(code: string): "carrier" | "own" | "pickup" {
  return code === "pickup" ? "pickup" : code === "own" ? "own" : "carrier";
}

export function storeOff(group: Pick<BasketGroup, "blocked">): boolean {
  return group.blocked === "store_paused" || group.blocked === "store_closed";
}

export function groupBlocked(group: Pick<BasketGroup, "blocked">): boolean {
  return group.blocked === "first_order_pending" || storeOff(group);
}

export function articleCount(group: Pick<BasketGroup, "lines">): number {
  return group.lines.reduce((n, l) => n + l.quantity, 0);
}

export function expectedDay(now: number, delayDays: number | null | undefined): Date | null {
  return delayDays === null || delayDays === undefined ? null : new Date(now + delayDays * DAY);
}

export function addableProducts<
  P extends { id: string; sold_out?: boolean | null; orderable?: boolean | null },
>(list: readonly P[], inOrder: readonly string[]): P[] {
  const already = new Set(inOrder);
  return list.filter((p) => !already.has(p.id) && !p.sold_out && p.orderable !== false);
}

interface OrderFacts {
  status: string;
  buyer_answer?: string | null;
  next_action?: string | null;
}

export function routeNow(o: OrderLike): { done: OrderStep | null; next: OrderStep | null } | null {
  const p = progressOf(o);
  if (p.ended) return null;
  if (p.current < 0) return { done: ORDER_STEPS[ORDER_STEPS.length - 1], next: null };
  return { done: p.current > 0 ? ORDER_STEPS[p.current - 1] : null, next: ORDER_STEPS[p.current] };
}

export function likeOf(o: OrderFacts): OrderLike {
  return {
    status: o.status,
    received: o.buyer_answer === "received",
    nextAction: o.next_action ?? null,
  };
}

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

export function isHero(sectionIndex: number, index: number, group: Group): boolean {
  return sectionIndex === 0 && index === 0 && group !== "done";
}

export function appendOlder<T extends { id: string }>(rows: readonly T[], next: readonly T[]): T[] {
  const seen = new Set(rows.map((r) => r.id));
  return [...rows, ...next.filter((n) => !seen.has(n.id))];
}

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

export function daysUntil(iso: string | null | undefined, today: Date): number | null {
  const d = dayParts(iso);
  if (!d) return null;
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const n = Math.round((d.date.getTime() - base.getTime()) / DAY);
  return n < 0 ? null : n;
}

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

export function statusDot(status: string, received: boolean): "blue" | "amber" | "mint" | "faint" {
  if (status === "shipped" || status === "confirmed") return "blue";
  if (status === "delivered") return "amber";
  if (received || status === "received") return "mint";
  return "faint";
}

export function nextDays(base: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    new Date(base + (i + 1) * DAY).toISOString().slice(0, 10),
  );
}

export function leftWordsOf(left: { hours: number; minutes: number }): {
  key: "h" | "m" | "hm";
  values: { h?: number; m?: number | string };
} {
  if (left.hours === 0) return { key: "m", values: { m: left.minutes } };
  if (left.minutes === 0) return { key: "h", values: { h: left.hours } };
  return { key: "hm", values: { h: left.hours, m: String(left.minutes).padStart(2, "0") } };
}

export function receiptIssuable(status: string): boolean {
  return (RECEIPT_STATES as readonly string[]).includes(status);
}

export function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "").slice(0, 2).toUpperCase();
}

export function tokenKey(token: string): string {
  return token.replace(/^--/, "").replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
}
