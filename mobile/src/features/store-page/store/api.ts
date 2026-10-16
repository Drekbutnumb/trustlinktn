// SYNCED FROM frontend/src/features/store-page/../store/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The store page's calls (build map SPG-1…6; contract `docs/contracts/section-8a-store-profile.md`):
 * the public page by slug (no sign-in), its products, reviews, disputes and posts, following, and
 * the owner's display settings. The facts record is TrustLinkTN's: nothing here writes it.
 */
import { api, unwrap } from "@/lib/api";
import { getDeviceKey } from "@/lib/auth";

import type { Sort } from "./data";

const slugOf = (slug: string) => ({ path: { slug } });

export function storePage(slug: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/stores/{slug}", { params: slugOf(slug), signal }));
}
export type StorePage = Awaited<ReturnType<typeof storePage>>;

export function storeProducts(
  slug: string,
  q: { q?: string; category?: string | null; sort?: Sort; group?: "month" },
  signal?: AbortSignal,
) {
  return unwrap(
    api.GET("/api/v1/public/stores/{slug}/products", {
      params: {
        ...slugOf(slug),
        query: {
          q: q.q || undefined,
          category: q.category ?? undefined,
          sort: q.sort,
          group: q.group,
        },
      },
      signal,
    }),
  );
}
export type StoreProducts = Awaited<ReturnType<typeof storeProducts>>;

export type ReviewFilter = "all" | "photos" | "not_as_described";
export type ReviewSort = "newest" | "useful";

/** The store's reviews: all, with a checked photo, or "pas comme annoncé"; newest or most useful. */
export function storeReviews(
  slug: string,
  signal?: AbortSignal,
  query: { filter?: ReviewFilter; sort?: ReviewSort } = {},
) {
  return unwrap(
    api.GET("/api/v1/public/stores/{slug}/reviews", {
      params: { ...slugOf(slug), query },
      signal,
    }),
  );
}

export function storeDisputes(slug: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/stores/{slug}/disputes", { params: slugOf(slug), signal }));
}

export function storePosts(profileId: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/stores/{profile_id}/posts", {
      params: { path: { profile_id: profileId } },
      signal,
    }),
  );
}

export function follow(profileId: string, notifyProducts?: boolean) {
  return unwrap(
    api.PUT("/api/v1/stores/{profile_id}/follow", {
      params: { path: { profile_id: profileId } },
      body: { notify_products: notifyProducts },
    }),
  );
}

export function unfollow(profileId: string) {
  return unwrap(
    api.DELETE("/api/v1/stores/{profile_id}/follow", {
      params: { path: { profile_id: profileId } },
    }),
  );
}

export function saveDisplay(body: {
  layout_code?: string;
  tint_code?: string;
  pinned_product_ids?: string[];
  showcase_blocks?: string[];
}) {
  return unwrap(api.PATCH("/api/v1/me/store/page", { body }));
}

/** The governorates' names (the page gives delivery zones by code). */
export function storeReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/stores", { signal }));
}

/**
 * The store's audience (DSH-5): the products its page showed, counted once per person (the server
 * keeps a keyed hash, never who; the owner's own visits are not counted). Fire and forget.
 */
export function recordStoreViews(productIds: string[]): void {
  if (!productIds.length) return;
  void api
    .POST("/api/v1/market/views", {
      body: { place: "store_page", product_ids: productIds.slice(0, 60) } as never,
      headers: { "X-Device-Key": getDeviceKey() },
    })
    .catch(() => undefined);
}

/** "Afficher le numéro": the store's business number (logged, rate-limited). */
export function showBusinessPhone(slug: string) {
  return unwrap(
    api.POST("/api/v1/public/stores/{slug}/business-phone", { params: { path: { slug } } }),
  );
}

/** "Utile" on a review (one per reader; never touches tiers or facts). */
export function markUseful(ratingId: string, on: boolean) {
  const params = { params: { path: { rating_id: ratingId } } };
  return unwrap(
    on
      ? api.PUT("/api/v1/reviews/{rating_id}/useful", params)
      : api.DELETE("/api/v1/reviews/{rating_id}/useful", params),
  );
}
