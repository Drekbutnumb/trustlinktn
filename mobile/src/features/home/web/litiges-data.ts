export const FOLLOWED_PAGES = 4;

export const NEW_POLL_MS = 60_000;

export const DISPUTE_REPORT = { subject: "personal_info", targetType: "dispute" } as const;

export const FEED_KEYS = { next: "j", previous: "k", open: "o" } as const;

export const NEWS_DOT = {
  dispute_new: "var(--amber)",
  dispute_answered: "var(--blue)",
  dispute_resolved: "var(--green)",
  dispute_decided: "var(--blue)",
  product_new: "var(--step-review)",
  product_price: "var(--step-review)",
  product_back: "var(--step-review)",
  order_milestone: "var(--step-review)",
} as const;
