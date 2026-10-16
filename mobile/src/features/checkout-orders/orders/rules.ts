// SYNCED FROM frontend/src/features/checkout-orders/../orders/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The orders' rules (pure, tested in `__tests__/rules.test.ts`): the five steps of the route line
 * (drawing orders-desktop: Passée, Confirmée, Remise au livreur, En route, Chez vous), which group an
 * order belongs to in a list (à vous / en route / terminées), and the one plain sentence that says
 * where it is, for the buyer or for the store.
 */

export const STEPS = ["placed", "confirmed", "shipped", "on_the_way", "home"] as const;
export type Step = (typeof STEPS)[number];
export type Role = "buyer" | "store";
export type Group = "toYou" | "onTheWay" | "done";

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

/** The list's group: something waits for you; on its way; finished. */
export function groupOf(o: OrderLike): Group {
  if (owes(o)) return "toYou";
  if ((ENDED as readonly string[]).includes(o.status) || o.received) return "done";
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

/** The day a parcel is expected, as the big date on the label ("02 VEN. oct."). */
export function dayParts(iso: string | null | undefined): { day: string; date: Date } | null {
  if (!iso) return null;
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return { day: String(date.getDate()).padStart(2, "0"), date };
}
