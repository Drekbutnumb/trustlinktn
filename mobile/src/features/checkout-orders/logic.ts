import { dinars } from "@/lib/money";

import { ORDER_CHIPS, ORDER_GROUPS, type OrderChip, type OrderTab } from "./data";
import { likeOf, type OrderFacts } from "./orders/flow";
import { groupOf, type Group } from "./orders/rules";

export {
  addableProducts,
  articleCount,
  expectedDay,
  firstStep,
  groupBlocked,
  modeKey,
  modeUsable,
  nextStepOf,
  pickGroup,
  storeOff,
} from "./checkout/flow";
export {
  daysUntil,
  likeOf,
  receiptIssuable,
  routeNow,
  statusDot,
  stubOf,
  timesOf,
} from "./orders/flow";

const DAY = 86_400_000;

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

export function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "").slice(0, 2).toUpperCase();
}

export function tokenKey(token: string): string {
  return token.replace(/^--/, "").replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
}
