import { ROUTES } from "@/lib/routes";

export const STEPS = ["placed", "confirmed", "shipped", "on_the_way", "home"] as const;
export type Step = (typeof STEPS)[number];
export type Role = "buyer" | "store";
export type Group = "toYou" | "waiting" | "onTheWay" | "done";

export const ENDED = ["cancelled", "declined", "refused", "returned", "not_picked_up"] as const;

export interface OrderLike {
  status: string;
  received: boolean;
  nextAction: string | null;
}

export function progressOf(o: OrderLike): { done: number; current: number; ended: boolean } {
  if ((ENDED as readonly string[]).includes(o.status)) return { done: 0, current: -1, ended: true };
  if (o.received) return { done: 5, current: -1, ended: false };
  switch (o.status) {
    case "pending_confirmation":
      return { done: 1, current: 1, ended: false };
    case "confirmed":
      return { done: 2, current: 2, ended: false };
    case "shipped":
      return { done: 3, current: 3, ended: false };
    case "delivered":
      return { done: 4, current: 4, ended: false };
    default:
      return { done: 0, current: 0, ended: false };
  }
}

export function owes(o: OrderLike): boolean {
  return !!o.nextAction && o.nextAction !== "cancel_possible";
}

export const STORE_MOVE = ["pending_confirmation", "confirmed"] as const;

export function groupOf(o: OrderLike): Group {
  if (owes(o)) return "toYou";
  if ((ENDED as readonly string[]).includes(o.status) || o.received || o.status === "delivered")
    return "done";
  if ((STORE_MOVE as readonly string[]).includes(o.status)) return "waiting";
  return "onTheWay";
}

export type Sentence =
  | "placed"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "received"
  | "cancelled"
  | "declined"
  | "refused"
  | "returned"
  | "not_picked_up";

export function sentenceOf(o: OrderLike): Sentence {
  if (o.received) return "received";
  const s = o.status as Sentence;
  const known: readonly string[] = [
    "placed",
    "confirmed",
    "shipped",
    "delivered",
    "cancelled",
    "declined",
    "refused",
    "returned",
    "not_picked_up",
  ];
  if (o.status === "pending_confirmation") return "placed";
  return known.includes(s) ? s : "placed";
}

export function timeLeft(
  until: string | null | undefined,
  now: number,
): { hours: number; minutes: number; past: boolean } | null {
  if (!until) return null;
  const end = new Date(until).getTime();
  if (Number.isNaN(end)) return null;
  const left = Math.ceil((end - now) / 60_000);
  if (left <= 0) return { hours: 0, minutes: 0, past: true };
  return { hours: Math.floor(left / 60), minutes: left % 60, past: false };
}

export interface ConfirmedMoves {
  ship: boolean;
  handOver: "to_buyer" | "in_person" | null;
  notPickedUp: boolean;
  pickupWaits: boolean;
  cancel: boolean;
}

export function confirmedMoves(
  actions: readonly string[],
  mode: string | null | undefined,
): ConfirmedMoves {
  const pickup = mode === "pickup";
  const own = mode === "own";
  return {
    ship: actions.includes("ship") && !pickup && !own,
    handOver: actions.includes("delivered") ? (pickup ? "to_buyer" : "in_person") : null,
    notPickedUp: pickup && actions.includes("not_picked_up"),
    pickupWaits: pickup && !actions.includes("not_picked_up"),
    cancel: actions.includes("cancel"),
  };
}

export interface BoardMove {
  action: "confirm" | "ship" | "delivered";
  to: "to_prepare" | "with_carrier" | "awaiting_buyer";
}

export function boardMove(
  column: string,
  o: { actions: readonly string[]; next_action?: string | null },
): BoardMove | null {
  if (column === "to_confirm")
    return o.actions.includes("confirm") ? { action: "confirm", to: "to_prepare" } : null;
  if (column === "to_prepare") {
    if (o.next_action === "hand_over" && o.actions.includes("delivered"))
      return { action: "delivered", to: "awaiting_buyer" };
    if (o.actions.includes("ship")) return { action: "ship", to: "with_carrier" };
  }
  return null;
}

export type ClaimAbout = "store" | "buyer" | "company";

export function claimFromOrder(orderId: string, about: ClaimAbout): string {
  return `${ROUTES.newClaim}?order=${encodeURIComponent(orderId)}&about=${about}`;
}

export function dayParts(iso: string | null | undefined): { day: string; date: Date } | null {
  if (!iso) return null;
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return { day: String(date.getDate()).padStart(2, "0"), date };
}

const STATE_SAYS_REPLY: readonly string[] = ["awaiting_response", "disputed", "unanswered"];

export function reportRowExtras(item: {
  status: string;
  outcome?: string | null;
  buyer_replied: boolean;
}): { outcome: string | null; replied: boolean | null } {
  return {
    outcome: item.outcome && item.outcome !== item.status ? item.outcome : null,
    replied: STATE_SAYS_REPLY.includes(item.status) ? null : item.buyer_replied,
  };
}
