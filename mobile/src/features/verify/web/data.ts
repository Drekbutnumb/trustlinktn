import type { IconName } from "@/components/ui";
import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";

export const SAMPLES: readonly { key: "store" | "number" | "verified"; value: string }[] = [
  { key: "store", value: DEMO_STORES.corroborated },
  { key: "number", value: DEMO_NUMBERS.anyTunisian },
  { key: "verified", value: DEMO_STORES.resolved },
];

export const HOW: readonly { key: "paste" | "gather" | "decide"; icon: IconName }[] = [
  { key: "paste", icon: "search" },
  { key: "gather", icon: "sparkles" },
  { key: "decide", icon: "verify" },
];

export const SCAN_STEPS = {
  store: ["identity", "reports", "answers", "photos", "orders"],
  phone: ["identity", "reports", "private"],
} as const;

export const RECEIPT_CRITERIA = [
  "matches_photos",
  "delivery_time",
  "communication",
  "packaging",
] as const;
export type ReceiptCriterion = (typeof RECEIPT_CRITERIA)[number];

export const MARKS = [1, 2, 3, 4, 5] as const;

export const RECEIPT_KINDS_FALLBACK = [
  "purchase_receipt",
  "delivery_slip",
  "parcel_label",
  "payment_receipt",
] as const;

export const RECEIPT_ACCEPT = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
  ".heic",
  ".heif",
].join(",");

export const RECEIPT_COMMENT_MAX = 1000;

export const RECEIPT_ERRORS = [
  "receipt_reused",
  "already_rated",
  "own_store",
  "evidence_invalid",
  "not_found",
  "store_required",
  "not_a_store",
] as const;

export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
] as const;

export const PRIVATE_ROWS = 6;

export const WATERMARK_REPEAT = 36;

export const SUMMARY_CODES = [
  "reviewed_claims",
  "under_review",
  "public_disputes",
  "answered",
  "settled",
  "confirmed_orders",
  "photos_elsewhere",
] as const;
