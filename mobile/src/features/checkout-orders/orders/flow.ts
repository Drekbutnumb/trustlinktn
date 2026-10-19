import {
  confirmedMoves,
  dayParts,
  progressOf,
  sentenceOf,
  STEPS,
  type ConfirmedMoves,
  type OrderLike,
  type Sentence,
  type Step,
} from "./rules";

const DAY = 86_400_000;

export const RECEIPT_STATES = ["confirmed", "shipped", "delivered"] as const;
export const STORE_URGENT = ["pending_confirmation", "confirmed", "shipped"] as const;

export interface OrderFacts {
  status: string;
  buyer_answer?: string | null;
  next_action?: string | null;
}

export function likeOf(o: OrderFacts): OrderLike {
  return {
    status: o.status,
    received: o.buyer_answer === "received",
    nextAction: o.next_action ?? null,
  };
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

export type StubLabel = "delivered" | "arrives" | "received" | "expected";
export type StubTone = "warn" | "red" | "faint";

export function stubOf(
  sentence: Sentence,
  expectedOn: string | null | undefined,
  receivedAt: string | null | undefined,
): { label: StubLabel; tone: StubTone; iso: string | null } {
  if (sentence === "delivered")
    return { label: "delivered", tone: "warn", iso: expectedOn ?? null };
  if (sentence === "shipped") return { label: "arrives", tone: "red", iso: expectedOn ?? null };
  if (sentence === "received")
    return { label: "received", tone: "faint", iso: receivedAt ?? expectedOn ?? null };
  return { label: "expected", tone: "faint", iso: expectedOn ?? null };
}

export type DotTone = "blue" | "amber" | "mint" | "faint";

export function statusDot(status: string, received: boolean): DotTone {
  if (status === "shipped" || status === "confirmed") return "blue";
  if (status === "delivered") return "amber";
  if (received || status === "received") return "mint";
  return "faint";
}

export function routeNow(o: OrderLike): { done: Step | null; next: Step | null } | null {
  const p = progressOf(o);
  if (p.ended) return null;
  if (p.current < 0) return { done: STEPS[STEPS.length - 1], next: null };
  return { done: p.current > 0 ? STEPS[p.current - 1] : null, next: STEPS[p.current] };
}

export function receiptIssuable(status: string): boolean {
  return (RECEIPT_STATES as readonly string[]).includes(status);
}

export interface OrderShape extends OrderFacts {
  can_cancel?: boolean | null;
  expected_on?: string | null;
  steps?: readonly { status: string; at: string }[] | null;
  last_event?: { at: string } | null;
  lines?: readonly { quantity: number }[] | null;
  total: string | number;
  subtotal?: string | number | null;
  fee?: string | number | null;
}

export interface OrderView {
  like: OrderLike;
  sentence: Sentence;
  times: Record<string, string | null>;
  dueDays: number | null;
  stub: ReturnType<typeof stubOf>;
  dot: DotTone;
  prepare: boolean;
  urgent: boolean;
  oneProduct: boolean;
  subtotal: string | number;
}

export function orderView(o: OrderShape, store: boolean, today: Date): OrderView {
  const like = likeOf(o);
  const sentence = sentenceOf(like);
  const times = timesOf(o);
  const lines = o.lines ?? [];
  const prepare = !store && o.status === "shipped" && !o.next_action;
  return {
    like,
    sentence,
    times,
    dueDays: daysUntil(o.expected_on, today),
    stub: stubOf(sentence, o.expected_on, times.received),
    dot: statusDot(o.status, like.received),
    prepare,
    urgent: store
      ? (STORE_URGENT as readonly string[]).includes(o.status) || !!o.next_action
      : prepare || !!o.next_action || !!o.can_cancel,
    oneProduct: lines.length === 1 && lines[0].quantity === 1,
    subtotal: o.subtotal ?? Number(o.total) - Number(o.fee ?? 0),
  };
}

export type BuyerTodo =
  | { kind: "confirm" }
  | { kind: "cancel" }
  | { kind: "received" }
  | { kind: "asPictured" }
  | { kind: "onTheWay"; prepare: boolean; anotherDay: string | null }
  | { kind: "review"; reviewed: boolean }
  | { kind: "wait" };

export function buyerTodo(
  o: OrderFacts & {
    can_cancel?: boolean | null;
    another_day?: { day: string } | null;
    rated?: boolean | null;
  },
  reviewed = false,
): BuyerTodo {
  if (o.next_action === "confirm") return { kind: "confirm" };
  if (o.can_cancel) return { kind: "cancel" };
  if (o.next_action === "answer_received") return { kind: "received" };
  if (o.next_action === "answer_as_pictured") return { kind: "asPictured" };
  if (o.status === "shipped" || o.status === "confirmed")
    return {
      kind: "onTheWay",
      prepare: o.status === "shipped" && !o.next_action,
      anotherDay: o.another_day?.day ?? null,
    };
  if (o.buyer_answer === "received") return { kind: "review", reviewed: reviewed || !!o.rated };
  return { kind: "wait" };
}

export type DeliveryKind = "pickup" | "own" | null;

export type StoreStep =
  | { kind: "shipped" }
  | { kind: "confirm" }
  | { kind: "confirmed"; moves: ConfirmedMoves; mode: DeliveryKind }
  | { kind: "howItWent" }
  | { kind: "report"; company: boolean }
  | { kind: "wait"; awaitBuyer: boolean };

export interface DayProposal {
  day: string;
  note: string | null;
}

export interface StoreTodo {
  proposal: DayProposal | null;
  step: StoreStep;
}

export function storeStep(
  o: OrderFacts & {
    actions?: readonly string[] | null;
    delivery?: { mode?: string | null } | null;
    tracking?: { carrier_code?: string | null } | null;
  },
): StoreStep {
  if (o.status === "shipped") return { kind: "shipped" };
  if (o.status === "pending_confirmation") return { kind: "confirm" };
  if (o.status === "confirmed") {
    const mode = o.delivery?.mode ?? null;
    return {
      kind: "confirmed",
      moves: confirmedMoves(o.actions ?? [], mode),
      mode: mode === "pickup" ? "pickup" : mode === "own" ? "own" : null,
    };
  }
  if (o.next_action === "answer_how_it_went") return { kind: "howItWent" };
  if (o.status === "refused" || o.status === "returned")
    return { kind: "report", company: !!o.tracking?.carrier_code };
  return { kind: "wait", awaitBuyer: o.status === "delivered" && o.buyer_answer !== "received" };
}

export function storeTodo(
  o: Parameters<typeof storeStep>[0] & { another_day?: DayProposal | null },
): StoreTodo {
  const proposal = o.another_day ?? null;
  return {
    proposal: proposal && (o.status === "confirmed" || o.status === "shipped") ? proposal : null,
    step: storeStep(o),
  };
}

export type ContactField = "phone" | "address";

export interface OrderUi {
  busy: boolean;
  notice: string | null;
  tracking: string;
  shown: Partial<Record<ContactField, string>>;
}

export type OrderUiAction =
  | { type: "start" }
  | { type: "done" }
  | { type: "failed"; notice: string }
  | { type: "tracking"; value: string }
  | { type: "shown"; field: ContactField; value: string };

export const ORDER_UI: OrderUi = { busy: false, notice: null, tracking: "", shown: {} };

export function orderUiReducer(ui: OrderUi, action: OrderUiAction): OrderUi {
  switch (action.type) {
    case "start":
      return { ...ui, busy: true, notice: null };
    case "done":
      return { ...ui, busy: false };
    case "failed":
      return { ...ui, busy: false, notice: action.notice };
    case "tracking":
      return { ...ui, tracking: action.value };
    case "shown":
      return { ...ui, shown: { ...ui.shown, [action.field]: action.value } };
  }
}

export function storeFactLines(facts: {
  orders: { finished_total: number };
  reply_hours?: number | null;
  as_pictured: { answered: number; yes: number };
}): {
  finished: number;
  reply: { unit: "none" } | { unit: "minutes" | "hours"; n: number };
  pictured: { answered: number; yes: number } | null;
} {
  const h = facts.reply_hours;
  return {
    finished: facts.orders.finished_total,
    reply:
      h == null
        ? { unit: "none" }
        : h < 1
          ? { unit: "minutes", n: Math.max(1, Math.round(h * 60)) }
          : { unit: "hours", n: Math.round(h) },
    pictured: facts.as_pictured.answered
      ? { answered: facts.as_pictured.answered, yes: facts.as_pictured.yes }
      : null,
  };
}
