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

export const ORDER_MOVES = ["confirm", "received", "not_received"] as const;

export const CONFIRM_FROM: readonly string[] = ["pending_confirmation", "confirmed", "shipped"];

export const ANSWER_FROM: readonly string[] = ["shipped", "delivered"];

export const NATIVE_PLATFORM = "trustlinktn";

export const SHARED_COUNTS = [
  "public_disputes",
  "resolved",
  "unanswered",
  "confirmed_orders",
] as const;

export const ORDER_ERRORS = [
  "not_the_buyer",
  "order_cancelled",
  "invalid_transition",
  "already_received",
  "not_found",
  "rate_limited",
  "network_error",
] as const;

export const RESEND_ERRORS = [
  "no_email",
  "email_already_verified",
  "rate_limited",
  "email_unavailable",
  "network_error",
] as const;
