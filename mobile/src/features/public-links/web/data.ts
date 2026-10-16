// SYNCED FROM frontend/src/features/public-links/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The lists of the public link pages, as data: adding a state, a count or a move is adding one
 * item here (and its words in messages/public-links.json).
 */

/**
 * The order states the backend knows (lookup table `order_statuses`, backend
 * `models/commerce.py`). A state added later shows its code until it is worded here.
 */
export const ORDER_STATUSES = [
  "pending_confirmation",
  "confirmed",
  "shipped",
  "delivered",
  "refused",
  "returned",
  "cancelled",
  "declined",
  "not_picked_up",
] as const;

/**
 * What the buyer can do from the order link (`POST /public/orders/{token}/…`). It travels as
 * `?do=` through the sign-in, so the move the buyer clicked happens on the way back.
 */
export const ORDER_MOVES = ["confirm", "received", "not_received"] as const;

/**
 * "Confirmer ma commande" is offered while the order still moves and the buyer has not confirmed
 * it (the backend refuses only a cancelled order; once delivered, "Je l'ai reçue" confirms too).
 */
export const CONFIRM_FROM: readonly string[] = ["pending_confirmation", "confirmed", "shipped"];

/** "Je l'ai reçue" / "Je ne l'ai pas reçue": once the parcel left the store (backend
 * `RECEIVED_FROM` / `NOT_RECEIVED_FROM` also accept `confirmed`, but nothing can arrive before it
 * is shipped). */
export const ANSWER_FROM: readonly string[] = ["shipped", "delivered"];

/** The platform code of a store born on TrustLinkTN (backend `NATIVE_PLATFORM`): its page is
 * here (`/stores/<handle>`), not elsewhere. */
export const NATIVE_PLATFORM = "trustlinktn";

/** The four counts of a shared report (`SharedCountsOut`), in reading order. */
export const SHARED_COUNTS = [
  "public_disputes",
  "resolved",
  "unanswered",
  "confirmed_orders",
] as const;

/** The error codes the link pages word themselves (anything else: the generic line). */
export const ORDER_ERRORS = [
  "not_the_buyer",
  "order_cancelled",
  "invalid_transition",
  "already_received",
  "not_found",
  "rate_limited",
  "network_error",
] as const;

/** What `POST /auth/email/resend` can answer besides "sent". */
export const RESEND_ERRORS = [
  "no_email",
  "email_already_verified",
  "rate_limited",
  "email_unavailable",
  "network_error",
] as const;
