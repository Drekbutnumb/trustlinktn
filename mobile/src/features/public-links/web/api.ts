// SYNCED FROM frontend/src/features/public-links/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The calls of the pages behind the links the backend sends (api map 1 "Pages the backend links
 * to", 3.3, 3.5, 3.6, 4.0; `GET /public/checks/{code}`). All public, no sign-in, except the
 * order moves and the e-mail resend. A number typed in the trust card's check travels in the
 * POST body only, never in a URL.
 */
import { api, unwrap, type components, type paths } from "@/lib/api";

type Schemas = components["schemas"];

export type EmailVerified = Schemas["EmailVerifyOut"];
export type SharedReport = Schemas["SharedReportOut"];
export type TrustCard = Schemas["PublicCardOut"];
export type PublicRating = Schemas["PublicRatingOut"];
export type LinkStore = Schemas["StoreOut"];
export type Receipt = Schemas["ReceiptCheckOut"];
export type PublicOrder = Schemas["PublicOrderOut"];
export type NotReceived = Schemas["NotReceivedOut"];

/** `POST /auth/email/verify {token}` (the link of the confirmation e-mail; no sign-in).
 * Errors: `400 email_token_invalid`, `422 invalid_input` (a cut token). */
export function verifyEmailLink(token: string) {
  return unwrap(api.POST("/api/v1/auth/email/verify", { body: { token } }));
}

/** `POST /auth/email/resend` (signed in): a new link, older ones stop working.
 * Errors: `no_email`, `email_already_verified`, `rate_limited`, `email_unavailable`. */
export function resendEmailLink() {
  return unwrap(api.POST("/api/v1/auth/email/resend"));
}

/** `GET /public/checks/{code}`: the neutral preview of a shared store report.
 * Errors: `404 not_found`, `429 rate_limited`. */
export function sharedReport(code: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/checks/{code}", { params: { path: { code } }, signal }));
}

/** `GET /public/cards/{slug}` (api map 3.3): live facts; each read counts a view.
 * Errors: `404 not_found` (unknown, revoked or lapsed card). */
export function trustCard(slug: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/cards/{slug}", { params: { path: { slug } }, signal }));
}

/** `POST /public/cards/{slug}/check {value}`: match / no match / unreadable (null), never which
 * number it is. Errors: `404 not_found`, `429 rate_limited`. */
export function checkTrustCard(slug: string, value: string) {
  return unwrap(
    api.POST("/api/v1/public/cards/{slug}/check", { params: { path: { slug } }, body: { value } }),
  );
}

/** The card's QR code (PNG) for an `<img>` and its download: the schema's path, filled in. */
const CARD_QR: keyof paths = "/api/v1/public/cards/{slug}/qr.png";
export function trustCardQrSrc(slug: string): string {
  return CARD_QR.replace("{slug}", encodeURIComponent(slug));
}

/** `GET /public/receipts/{number}` (api map 3.5): an unknown number answers `valid: false`. */
export function receipt(number: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/receipts/{number}", { params: { path: { number } }, signal }),
  );
}

/** `GET /public/orders/{token}` (api map 3.6): the order as the link shows it, never the
 * buyer's own data. Errors: `404 not_found`. */
export function publicOrder(token: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/orders/{token}", { params: { path: { token } }, signal }));
}

const tokenOf = (token: string) => ({ params: { path: { token } } });

/** `POST …/confirm` (signed in with the order's number).
 * Errors: `not_found`, `not_the_buyer`, `order_cancelled`. */
export function confirmOrder(token: string) {
  return unwrap(api.POST("/api/v1/public/orders/{token}/confirm", tokenOf(token)));
}

/** `POST …/received`. Errors: `not_found`, `not_the_buyer`, `invalid_transition`. */
export function orderReceived(token: string) {
  return unwrap(api.POST("/api/v1/public/orders/{token}/received", tokenOf(token)));
}

/** `POST …/not-received`: the order and a pre-filled claim about the store.
 * Errors: `not_found`, `not_the_buyer`, `already_received`, `invalid_transition`. */
export function orderNotReceived(token: string) {
  return unwrap(api.POST("/api/v1/public/orders/{token}/not-received", tokenOf(token)));
}

/**
 * The id of this order in "Mes commandes" (signed in as its buyer): `GET /me/orders?q=<reference>`
 * finds an order by its number. `null` when it is not one of the account's orders.
 */
export async function myOrderId(reference: string, signal?: AbortSignal): Promise<string | null> {
  const rows = await unwrap(
    api.GET("/api/v1/me/orders", { params: { query: { q: reference, limit: 10 } }, signal }),
  );
  return rows.find((row) => row.reference === reference)?.id ?? null;
}
