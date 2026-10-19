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

export function verifyEmailLink(token: string) {
  return unwrap(api.POST("/api/v1/auth/email/verify", { body: { token } }));
}

export function resendEmailLink() {
  return unwrap(api.POST("/api/v1/auth/email/resend"));
}

export function sharedReport(code: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/checks/{code}", { params: { path: { code } }, signal }));
}

export function trustCard(slug: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/cards/{slug}", { params: { path: { slug } }, signal }));
}

export function checkTrustCard(slug: string, value: string) {
  return unwrap(
    api.POST("/api/v1/public/cards/{slug}/check", { params: { path: { slug } }, body: { value } }),
  );
}

const CARD_QR: keyof paths = "/api/v1/public/cards/{slug}/qr.png";
export function trustCardQrSrc(slug: string): string {
  return CARD_QR.replace("{slug}", encodeURIComponent(slug));
}

export function receipt(number: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/receipts/{number}", { params: { path: { number } }, signal }),
  );
}

export function publicOrder(token: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/orders/{token}", { params: { path: { token } }, signal }));
}

const tokenOf = (token: string) => ({ params: { path: { token } } });

export function confirmOrder(token: string) {
  return unwrap(api.POST("/api/v1/public/orders/{token}/confirm", tokenOf(token)));
}

export function orderReceived(token: string) {
  return unwrap(api.POST("/api/v1/public/orders/{token}/received", tokenOf(token)));
}

export function orderNotReceived(token: string) {
  return unwrap(api.POST("/api/v1/public/orders/{token}/not-received", tokenOf(token)));
}

export async function myOrderId(reference: string, signal?: AbortSignal): Promise<string | null> {
  const rows = await unwrap(
    api.GET("/api/v1/me/orders", { params: { query: { q: reference, limit: 10 } }, signal }),
  );
  return rows.find((row) => row.reference === reference)?.id ?? null;
}
