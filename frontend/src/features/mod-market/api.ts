/**
 * The calls of the Marché moderation pages, through the typed client only.
 *
 * Staff (moderator or admin): the report queue and one case (`/moderation/market`), its decision;
 * the products of a sensitive category waiting for a first look (`/admin/products/review`), their
 * decision and taking a product down. Read-only extras, public: the product as the Marché shows
 * it, the thread under it (a store's answer asking to be paid first carries `warning: "pay_first"`:
 * shown, never blocked), the catalogue's names, a store's short name and page (its tier).
 */
import { api, unwrap, type components } from "@/lib/api";

import { REPORTS_PAGE, REVIEW_LIMIT, THREAD_LIMIT, type ReportStatus, type Target } from "./data";

type S = components["schemas"];

export type MarketReport = S["MarketReportItemOut"];
export type MarketReportPage = S["Page_MarketReportItemOut_"];
export type ModReport = S["ModReportOut"];
export type MarketDecisionOut = S["MarketDecisionOut"];
export type ReviewPage = S["ProductReviewPage"];
export type ReviewItem = S["ProductReviewItemOut"];
export type ProductDecisionOut = S["ProductDecisionOut"];
export type MarketProduct = S["MarketProductOut"];
export type MarketComment = S["MarketCommentOut"];
export type Media = S["MediaOut"];
export type PhotoFacts = S["MediaFactsOut"];

/* ---------- the report queue ---------- */

export function listReports(
  q: { status: ReportStatus; target?: Target | null; cursor?: string | null; limit?: number },
  signal?: AbortSignal,
) {
  return unwrap(
    api.GET("/api/v1/moderation/market", {
      params: {
        query: {
          status: q.status,
          target_type: q.target ?? undefined,
          cursor: q.cursor ?? undefined,
          limit: q.limit ?? REPORTS_PAGE,
        },
      },
      signal,
    }),
  );
}

export function getReportCase(target: Target, id: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/moderation/market/{target_type}/{target_id}", {
      params: { path: { target_type: target, target_id: id } },
      signal,
    }),
  );
}

export function decideReport(
  target: Target,
  id: string,
  body: { action: "remove" | "hide" | "restore" | "dismiss"; reason?: string | null },
) {
  return unwrap(
    api.POST("/api/v1/moderation/market/{target_type}/{target_id}/decision", {
      params: { path: { target_type: target, target_id: id } },
      body,
    }),
  );
}

/* ---------- products to check ---------- */

export function listToReview(signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/admin/products/review", {
      params: { query: { limit: REVIEW_LIMIT } },
      signal,
    }),
  );
}

export function decideProduct(
  id: string,
  body: { decision: "approve" | "refuse"; reason?: string | null },
) {
  return unwrap(
    api.POST("/api/v1/admin/products/{product_id}/decision", {
      params: { path: { product_id: id } },
      body,
    }),
  );
}

export function removeProduct(id: string, reason: string) {
  return unwrap(
    api.POST("/api/v1/admin/products/{product_id}/remove", {
      params: { path: { product_id: id } },
      body: { reason },
    }),
  );
}

/* ---------- read-only context (public) ---------- */

/** The product as the Marché shows it (`404 product_not_found` once it is not public). */
export function getMarketProduct(id: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/market/products/{product_id}", {
      params: { path: { product_id: id } },
      signal,
    }),
  );
}

/** The thread under a product, newest first (a removed comment with replies is a placeholder). */
export function getThread(productId: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/market/products/{product_id}/comments", {
      params: {
        path: { product_id: productId },
        query: { filter: "all", sort: "new", limit: THREAD_LIMIT },
      },
      signal,
    }),
  );
}

/** Names of the catalogue's codes (categories, conditions, statuses), the sensitive categories,
 * what the Marché forbids. */
export function getCatalogue(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/catalogue", { signal }));
}
export type Catalogue = Awaited<ReturnType<typeof getCatalogue>>;

/** A store's short name by its profile id (`404` when it has no public page). */
export function storeSlug(profileId: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
      params: { path: { profile_id: profileId } },
      signal,
    }),
  );
}

/** A store's public page (its evidence tier is `facts.evidence_state`). */
export function getStorePage(slug: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/public/stores/{slug}", {
      params: { path: { slug } },
      signal,
    }),
  );
}
export type StorePage = Awaited<ReturnType<typeof getStorePage>>;
