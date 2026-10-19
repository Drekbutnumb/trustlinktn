export const OFFLINE_DIR = "offline";
export const OFFLINE_WEB_PREFIX = "tl_off_";
export const OFFLINE_VERSION = 1;

export const OFFLINE_KEYS = {
  orders: "orders",
  ordersSummary: "orders-summary",
  order: (id: string) => `order-${id}`,
  storeFacts: (slug: string) => `facts-${slug}`,
  checks: "checks",
  report: (input: string) => `report-${hashOf(input.trim().toLowerCase())}`,
  disputes: "disputes",
  disputesCounts: "disputes-counts",
} as const;

export const OFFLINE_LIMITS: readonly { prefix: string; keep: number }[] = [
  { prefix: "order-", keep: 30 },
  { prefix: "facts-", keep: 30 },
  { prefix: "report-", keep: 20 },
];

export function hashOf(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function fileNameOf(key: string): string {
  return `${key.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
}
