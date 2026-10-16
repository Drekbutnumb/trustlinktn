// SYNCED FROM frontend/src/features/public-links/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The pure rules of the public link pages: which moves an order link offers, where a move goes
 * after the sign-in, how an error reads. No React here (tested in __tests__/rules.test.ts).
 */
import { isApiError } from "@/lib/api";
import { orderLinkHref, ROUTES, scanReportHref, storeHref } from "@/lib/routes";

import { ANSWER_FROM, CONFIRM_FROM, NATIVE_PLATFORM, ORDER_MOVES, ORDER_STATUSES } from "./data";

export type OrderMove = (typeof ORDER_MOVES)[number];
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** The `?do=` of the order link: the move clicked before the sign-in. */
export const DO_PARAM = "do";

export function isOrderMove(value: string | null | undefined): value is OrderMove {
  return !!value && (ORDER_MOVES as readonly string[]).includes(value);
}

export function isKnownStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

/** What the order link knows of the order (`PublicOrderOut`). */
export interface OrderFacts {
  status: string;
  buyer_confirmed: boolean;
  buyer_answer: string | null;
  rated: boolean;
}

/**
 * The moves the link offers now, in the order they show: confirm while the order still moves and
 * the buyer has not confirmed it; once shipped, "Je l'ai reçue" (also after "pas reçue": received
 * wins) and "Je ne l'ai pas reçue" while the buyer has not answered. A cancelled order offers none.
 */
export function movesFor(order: OrderFacts): OrderMove[] {
  if (order.status === "cancelled") return [];
  const moves: OrderMove[] = [];
  if (!order.buyer_confirmed && CONFIRM_FROM.includes(order.status)) moves.push("confirm");
  if (order.buyer_answer !== "received" && ANSWER_FROM.includes(order.status)) {
    moves.push("received");
    if (order.buyer_answer === null) moves.push("not_received");
  }
  return moves;
}

/** "Noter la boutique": the buyer said received and has not rated this order yet. */
export function canReview(order: OrderFacts): boolean {
  return order.buyer_answer === "received" && !order.rated;
}

/** The order link with the move to make on the way back from the sign-in (`/o/<token>?do=…`). */
export function orderLinkWithMove(token: string, move?: OrderMove): string {
  const path = orderLinkHref(token);
  return move ? `${path}?${DO_PARAM}=${move}` : path;
}

/** The claim window started from this order, about its store (claim-window package). */
export function claimFromOrderHref(orderId: string): string {
  return `${ROUTES.newClaim}?order=${encodeURIComponent(orderId)}&about=store`;
}

/**
 * How an error reads on these pages: its code when the page words it (`known`), else
 * `network_error` when the API was not reached, else `failed`.
 */
export function errorWord<K extends string>(error: unknown, known: readonly K[]): K | "failed" {
  if (!isApiError(error)) return "failed";
  if ((known as readonly string[]).includes(error.code)) return error.code as K;
  return "failed";
}

/** Minutes until a rate limit lifts (rounded up), or `null` when the API did not say. */
export function retryMinutes(error: unknown): number | null {
  if (!isApiError(error) || error.retryAfterSeconds === null) return null;
  return Math.max(1, Math.ceil(error.retryAfterSeconds / 60));
}

/**
 * The state of a page read from a link: `gone` (404: unknown, revoked, lapsed or no longer
 * public), `rate_limited`, `network_error` (the API was not reached) or `failed`.
 */
export type LinkFailure = "gone" | "rate_limited" | "network_error" | "failed";

export function linkFailure(error: unknown): LinkFailure {
  if (!isApiError(error)) return "failed";
  if (error.status === 404) return "gone";
  if (error.isRateLimited) return "rate_limited";
  if (error.isNetworkError) return "network_error";
  return "failed";
}

/**
 * The e-mail link's answer: `invalid` for a used, expired, replaced or cut token (`400
 * email_token_invalid`, `422 invalid_input`), else as any other failure.
 */
export function emailFailure(error: unknown): "invalid" | "network_error" | "failed" {
  if (!isApiError(error)) return "failed";
  if (error.is("email_token_invalid", "invalid_input")) return "invalid";
  return error.isNetworkError ? "network_error" : "failed";
}

/**
 * Where "Voir la boutique" goes: a store born here has its page on TrustLinkTN
 * (`/stores/<handle>`); any other store opens its report in Vérifier (`/check?q=<its link>`).
 */
export function storeLinkHref(store: {
  platform: string | null;
  handle: string | null;
  url: string;
}) {
  if (store.platform === NATIVE_PLATFORM && store.handle) return storeHref(store.handle);
  return scanReportHref(store.url);
}

/** A store's name as the links show it: `@handle`, else its link without the scheme. */
export function storeName(store: { handle: string | null; url: string }): string {
  if (store.handle) return `@${store.handle.replace(/^@/, "")}`;
  return store.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** Two letters for the store's mark. */
export function initialsOf(name: string): string {
  return (
    name
      .replace(/^@/, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .slice(0, 2)
      .toUpperCase() || "··"
  );
}
