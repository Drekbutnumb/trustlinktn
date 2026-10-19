import type { Deadlines } from "./api";

const TUNIS = "Africa/Tunis";

export function tunisDay(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TUNIS }).format(at);
}

function daysApart(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

export type DayKey = "today" | "yesterday" | "week" | `date:${string}`;

export function dayKeyOf(at: string, now: Date): DayKey {
  const apart = daysApart(tunisDay(now), tunisDay(new Date(at)));
  if (apart <= 0) return "today";
  if (apart === 1) return "yesterday";
  if (apart < 7) return "week";
  return `date:${tunisDay(new Date(at))}`;
}

export function groupByDay<T>(
  items: readonly T[],
  atOf: (item: T) => string,
  now: Date,
): { key: DayKey; items: T[] }[] {
  const groups: { key: DayKey; items: T[] }[] = [];
  for (const item of items) {
    const key = dayKeyOf(atOf(item), now);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, items: [item] });
  }
  return groups;
}

export interface DisputeChoice {
  key: string;
  caseNumber: string | null;
  title: string;
  name: string | null;
  state: "unverified" | "final_review" | "verified" | null;
  role: "reporter" | "store";
  shareable: boolean;
}

interface ClaimIn {
  id: string;
  title: string;
  case_number?: string | null;
  public_state?: "unverified" | "final_review" | "verified" | null;
  content_hidden: boolean;
  target: { kind: string; name: string | null };
}

export function disputeChoices(
  mine: readonly ClaimIn[],
  against: readonly ClaimIn[],
): DisputeChoice[] {
  const row = (c: ClaimIn, role: DisputeChoice["role"]): DisputeChoice => {
    const shareable = Boolean(c.case_number && c.public_state && c.target.kind !== "person");
    return {
      key: c.case_number ?? c.id,
      caseNumber: c.case_number ?? null,
      title: c.content_hidden ? (c.case_number ?? "") : c.title,
      name: c.target.kind === "person" ? null : c.target.name,
      state: c.public_state ?? null,
      role,
      shareable,
    };
  };
  const seen = new Set<string>();
  const out: DisputeChoice[] = [];
  for (const d of [
    ...mine.map((c) => row(c, "reporter")),
    ...against.map((c) => row(c, "store")),
  ]) {
    if (seen.has(d.key)) continue;
    seen.add(d.key);
    out.push(d);
  }
  return out.sort((a, b) => Number(b.shareable) - Number(a.shareable));
}

export function composeMissing(
  mode: "question" | "discussion" | "store" | "dispute",
  input: { title: string; body: string; picked: boolean },
  titleMin: number,
): "title" | "dispute" | "question" | null {
  if (mode === "dispute") {
    if (!input.picked) return "dispute";
    return input.body.trim() ? null : "question";
  }
  return input.title.trim().length < titleMin ? "title" : null;
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function priceOf(input: string): string | null {
  const v = input
    .trim()
    .replace(/\s*(dt|tnd|د\.ت)\s*$/i, "")
    .replace(/\s/g, "")
    .replace(",", ".");
  return /^\d{1,9}(\.\d{1,3})?$/.test(v) ? v : null;
}

export type AgoLine =
  | { key: "now" }
  | { key: "minutes"; values: { n: number } }
  | { key: "hours"; values: { n: number } }
  | { key: "yesterday" }
  | { key: "date"; values: { date: Date } };

export function agoOf(at: string, now: Date): AgoLine {
  const minutes = Math.floor((now.getTime() - Date.parse(at)) / 60_000);
  if (minutes < 1) return { key: "now" };
  if (minutes < 60) return { key: "minutes", values: { n: minutes } };
  const key = dayKeyOf(at, now);
  if (key === "today") return { key: "hours", values: { n: Math.floor(minutes / 60) } };
  if (key === "yesterday") return { key: "yesterday" };
  return { key: "date", values: { date: new Date(at) } };
}

export function subOf(
  it: Pick<
    Deadlines["days"][number]["items"][number],
    "claim_id" | "title" | "order_reference" | "side" | "kind" | "store"
  >,
): string[] {
  if (it.claim_id) return it.title ? [`« ${it.title} »`] : [];
  return [
    it.title,
    it.order_reference ? `#${it.order_reference}` : null,
    it.side === "buyer" || it.kind === "orders_to_hand_over" ? it.store?.name : null,
  ].filter((p): p is string => !!p);
}
