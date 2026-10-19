import { isApiError } from "@/lib/api";
import { orderLinkHref, ROUTES, scanReportHref, storeHref } from "@/lib/routes";

import { ANSWER_FROM, CONFIRM_FROM, NATIVE_PLATFORM, ORDER_MOVES, ORDER_STATUSES } from "./data";

export type OrderMove = (typeof ORDER_MOVES)[number];
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DO_PARAM = "do";

export function isOrderMove(value: string | null | undefined): value is OrderMove {
  return !!value && (ORDER_MOVES as readonly string[]).includes(value);
}

export function isKnownStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

export interface OrderFacts {
  status: string;
  buyer_confirmed: boolean;
  buyer_answer: string | null;
  rated: boolean;
}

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

export function canReview(order: OrderFacts): boolean {
  return order.buyer_answer === "received" && !order.rated;
}

export function orderLinkWithMove(token: string, move?: OrderMove): string {
  const path = orderLinkHref(token);
  return move ? `${path}?${DO_PARAM}=${move}` : path;
}

export function claimFromOrderHref(orderId: string): string {
  return `${ROUTES.newClaim}?order=${encodeURIComponent(orderId)}&about=store`;
}

export function errorWord<K extends string>(error: unknown, known: readonly K[]): K | "failed" {
  if (!isApiError(error)) return "failed";
  if ((known as readonly string[]).includes(error.code)) return error.code as K;
  return "failed";
}

export function retryMinutes(error: unknown): number | null {
  if (!isApiError(error) || error.retryAfterSeconds === null) return null;
  return Math.max(1, Math.ceil(error.retryAfterSeconds / 60));
}

export type LinkFailure = "gone" | "rate_limited" | "network_error" | "failed";

export function linkFailure(error: unknown): LinkFailure {
  if (!isApiError(error)) return "failed";
  if (error.status === 404) return "gone";
  if (error.isRateLimited) return "rate_limited";
  if (error.isNetworkError) return "network_error";
  return "failed";
}

export function emailFailure(error: unknown): "invalid" | "network_error" | "failed" {
  if (!isApiError(error)) return "failed";
  if (error.is("email_token_invalid", "invalid_input")) return "invalid";
  return error.isNetworkError ? "network_error" : "failed";
}

export function storeLinkHref(store: {
  platform: string | null;
  handle: string | null;
  url: string;
}) {
  if (store.platform === NATIVE_PLATFORM && store.handle) return storeHref(store.handle);
  return scanReportHref(store.url);
}

export function storeName(store: { handle: string | null; url: string }): string {
  if (store.handle) return `@${store.handle.replace(/^@/, "")}`;
  return store.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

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

export interface CheckedLookalike {
  handle?: string | null;
  name?: string | null;
  url: string;
  verification_kind: "social" | "native";
}

export function checkedLookalikeName(l: CheckedLookalike): string {
  if (l.handle) return `@${l.handle}`;
  return l.name ?? l.url;
}
