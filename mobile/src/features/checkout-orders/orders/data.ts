export const RETURN_REASONS = [
  "unreachable",
  "refused_at_door",
  "wrong_address",
  "changed_mind",
  "damaged",
  "other",
] as const;

export const DECLINE_REASONS = [
  "out_of_stock",
  "price_error",
  "cannot_deliver",
  "buyer_unreachable",
  "other",
] as const;

export const BOARD_COLUMNS = [
  "to_confirm",
  "to_prepare",
  "with_carrier",
  "awaiting_buyer",
  "done",
] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];
export const BOARD_DOT: Record<BoardColumn, string> = {
  to_confirm: "var(--warn-text)",
  to_prepare: "var(--red-text)",
  with_carrier: "var(--step-blue)",
  awaiting_buyer: "var(--faint)",
  done: "var(--green)",
};

export const CHANNELS = [
  "facebook",
  "instagram",
  "tiktok",
  "phone",
  "whatsapp",
  "shop",
  "other",
] as const;

export const STORE_CANCEL_REASONS = [
  "out_of_stock",
  "buyer_asked",
  "cannot_deliver",
  "other",
] as const;

export const ANOTHER_DAY_MAX = 7;

export const LIST_TABS = {
  all: "all",
  toYou: "to_do",
  waiting: "waiting",
  onTheWay: "on_the_way",
  done: "done",
} as const;
export type ListTab = keyof typeof LIST_TABS;

export const ORDERS_PAGE = 50;

export const CLAIM_STATES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
] as const;
