// SYNCED FROM frontend/src/features/verify/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Vérifier page's lists, as data (a sample, a step or a section is one more item).
 * Words live in `messages/verify-*.json`; here only codes, icons and values.
 */
import type { IconName } from "@/components/ui";
import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";

/** "Essayer :" (the demo seed's inputs: store links are public, the number is a demo persona). */
export const SAMPLES: readonly { key: "store" | "number" | "verified"; value: string }[] = [
  { key: "store", value: DEMO_STORES.corroborated },
  { key: "number", value: DEMO_NUMBERS.anyTunisian },
  { key: "verified", value: DEMO_STORES.resolved },
];

/** How it works (drawing: 01 COLLER, 02 RASSEMBLER, 03 DÉCIDER). */
export const HOW: readonly { key: "paste" | "gather" | "decide"; icon: IconName }[] = [
  { key: "paste", icon: "search" },
  { key: "gather", icon: "sparkles" },
  { key: "decide", icon: "verify" },
];

/** What the scan gathers, in order (the steps light up one after the other). */
export const SCAN_STEPS = {
  store: ["identity", "reports", "answers", "photos", "orders"],
  phone: ["identity", "reports", "private"],
} as const;

/* ---- "Ajouter une preuve d'achat" (POST /ratings with a receipt photo) ---- */

/** The four marks of `POST /ratings` (1-5 each), in the window's order. */
export const RECEIPT_CRITERIA = [
  "matches_photos",
  "delivery_time",
  "communication",
  "packaging",
] as const;
export type ReceiptCriterion = (typeof RECEIPT_CRITERIA)[number];

/** One mark per button, from the lowest. */
export const MARKS = [1, 2, 3, 4, 5] as const;

/**
 * Until `GET /reference` answers (its `rating_proof_kinds` is the setting the backend checks), the
 * kinds the window offers. The reference's list replaces this one as soon as it is there.
 */
export const RECEIPT_KINDS_FALLBACK = [
  "purchase_receipt",
  "delivery_slip",
  "parcel_label",
  "payment_receipt",
] as const;

/** A proof of purchase is a photo or a PDF, never a video. */
export const RECEIPT_ACCEPT = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
  ".heic",
  ".heif",
].join(",");

/** The comment's limit (`RatingIn.comment`). */
export const RECEIPT_COMMENT_MAX = 1000;

/** Errors of `POST /ratings` the window words itself; any other code uses `errors.codes`. */
export const RECEIPT_ERRORS = [
  "receipt_reused",
  "already_rated",
  "own_store",
  "evidence_invalid",
  "not_found",
  "store_required",
  "not_a_store",
] as const;

/* ---- the reports' rows ---- */

/** Claim statuses a report row names (`ReportRowOut.status`, `BuyerReportItemOut.status`). */
export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
] as const;

/** At most this many rows of a private report before "Tout afficher". */
export const PRIVATE_ROWS = 6;

/** The watermark is repeated this many times over a private report. */
export const WATERMARK_REPEAT = 36;

/** The facts a check summarises (`GET /me/checks` `summary` codes), each with its own words. */
export const SUMMARY_CODES = [
  "reviewed_claims",
  "under_review",
  "public_disputes",
  "answered",
  "settled",
  "confirmed_orders",
  "photos_elsewhere",
] as const;
