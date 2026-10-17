// SYNCED FROM frontend/src/features/checkout-orders/../orders/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The orders' rules (pure, tested in `__tests__/rules.test.ts`): the five steps of the route line
 * (drawing orders-desktop: Passée, Confirmée, Remise au livreur, En route, Chez vous), which group an
 * order belongs to in a list (à vous / en attente / en route / terminées), and the one plain sentence
 * that says
 * where it is, for the buyer or for the store.
 */
import { ROUTES } from "@/lib/routes";

export const STEPS = ["placed", "confirmed", "shipped", "on_the_way", "home"] as const;
export type Step = (typeof STEPS)[number];
export type Role = "buyer" | "store";
export type Group = "toYou" | "waiting" | "onTheWay" | "done";

/** States that end the order without the parcel staying with the buyer. */
export const ENDED = ["cancelled", "declined", "refused", "returned", "not_picked_up"] as const;

export interface OrderLike {
  status: string;
  /** The buyer said received (or it became received alone). */
  received: boolean;
  /** Something waits for this reader (the API's `next_action`). */
  nextAction: string | null;
}

/** How far along the route line the order is: done steps, and the current one (−1 = none). */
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

/** Something waits for this reader (cancelling is possible, never owed). */
export function owes(o: OrderLike): boolean {
  return !!o.nextAction && o.nextAction !== "cancel_possible";
}

/** Not shipped yet: the store's move (to confirm it, or to prepare it). */
export const STORE_MOVE = ["pending_confirmation", "confirmed"] as const;

/**
 * The list's group, the API's own (`GET /me/orders?tab=`): something waits for you; waiting for the
 * store (to confirm or to prepare: not shipped yet); on its way (shipped); finished (ended, or
 * delivered with nothing left to answer).
 */
export function groupOf(o: OrderLike): Group {
  if (owes(o)) return "toYou";
  if ((ENDED as readonly string[]).includes(o.status) || o.received || o.status === "delivered")
    return "done";
  if ((STORE_MOVE as readonly string[]).includes(o.status)) return "waiting";
  return "onTheWay";
}

/** The key of the plain sentence ("Elle arrive jeudi.", "À préparer et à remettre au livreur."). */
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

/** What is left before a deadline (`confirm_by`), in whole minutes rounded up; `past` once it is
 * over (the server cancels the order on its own); null when there is no deadline. */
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

/** The buttons of a confirmed order on the store's page, from the moves the API allows
 * (`actions`) and the delivery mode: "Remis au livreur" only when a carrier takes it (never for a
 * pickup or the store's own delivery), "Remis à l'acheteur" for a pickup, "Remis en main propre"
 * otherwise, "Non retiré" once the pickup hold is over. */
export interface ConfirmedMoves {
  ship: boolean;
  handOver: "to_buyer" | "in_person" | null;
  notPickedUp: boolean;
  /** A pickup order still inside its hold: "Non retiré" comes later. */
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

/** A card of the Commandes board moved to its next column: the move it runs (the card's own
 * button) and where it lands. Only the columns whose cards have a button; never backwards. */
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
    // a pickup or the store's own delivery is handed over in person; a carrier takes the rest
    if (o.next_action === "hand_over" && o.actions.includes("delivered"))
      return { action: "delivered", to: "awaiting_buyer" };
    if (o.actions.includes("ship")) return { action: "ship", to: "with_carrier" };
  }
  return null;
}

/** Who a claim from an order is about: the store (the buyer files), the buyer or the delivery
 * company (the store files). */
export type ClaimAbout = "store" | "buyer" | "company";

/** The claim window, opened from an order: it reads the order and pre-fills the claim. */
export function claimFromOrder(orderId: string, about: ClaimAbout): string {
  return `${ROUTES.newClaim}?order=${encodeURIComponent(orderId)}&about=${about}`;
}

/** The day a parcel is expected, as the big date on the label ("02 VEN. oct."). */
export function dayParts(iso: string | null | undefined): { day: string; date: Date } | null {
  if (!iso) return null;
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return { day: String(date.getDate()).padStart(2, "0"), date };
}

/** The states of a buyer report's claim whose own words already say whether the buyer answered
 * ("attend la réponse", "a répondu avec d'autres preuves", "resté sans réponse"). */
const STATE_SAYS_REPLY: readonly string[] = ["awaiting_response", "disputed", "unanswered"];

/**
 * What one row of a buyer report adds after its state: the outcome when it says something the
 * state does not ("resté sans réponse" is not followed by "issue : sans réponse"), and whether
 * the buyer answered when the state does not say it already. One idea, said once.
 */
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
