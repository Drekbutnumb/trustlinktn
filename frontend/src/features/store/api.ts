import { api, unwrap } from "@/lib/api";
import { uploadMedia } from "@/lib/api/uploads";
import { getDeviceKey } from "@/lib/auth";

import type { Sort } from "./data";

const slugOf = (slug: string) => ({ path: { slug } });

export function storePage(slug: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/stores/{slug}", { params: slugOf(slug), signal }));
}
export type StorePage = Awaited<ReturnType<typeof storePage>>;

export function storeProducts(
  slug: string,
  q: {
    q?: string;
    category?: string | null;
    sort?: Sort;
    group?: "month";
    in_stock?: boolean;
    price_min?: number;
    price_max?: number;
    cursor?: string | null;
    limit?: number;
  },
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
          in_stock: q.in_stock || undefined,
          price_min: q.price_min,
          price_max: q.price_max,
          cursor: q.cursor ?? undefined,
          limit: q.limit,
        },
      },
      signal,
    }),
  );
}
export type StoreProducts = Awaited<ReturnType<typeof storeProducts>>;

export type ReviewFilter = "all" | "photos" | "not_as_described";
export type ReviewSort = "newest" | "useful";

export function storeReviews(
  slug: string,
  signal?: AbortSignal,
  query: { filter?: ReviewFilter; sort?: ReviewSort; cursor?: string } = {},
) {
  return unwrap(
    api.GET("/api/v1/public/stores/{slug}/reviews", {
      params: { ...slugOf(slug), query },
      signal,
    }),
  );
}

export function storeDisputes(slug: string, signal?: AbortSignal, cursor?: string | null) {
  return unwrap(
    api.GET("/api/v1/public/stores/{slug}/disputes", {
      params: { ...slugOf(slug), query: { cursor: cursor ?? undefined } },
      signal,
    }),
  );
}
export type StoreDisputes = Awaited<ReturnType<typeof storeDisputes>>;

export function storePosts(profileId: string, signal?: AbortSignal, cursor?: string | null) {
  return unwrap(
    api.GET("/api/v1/stores/{profile_id}/posts", {
      params: { path: { profile_id: profileId }, query: { cursor: cursor ?? undefined } },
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
  cover_media_id?: string | null;
  logo_media_id?: string | null;
}) {
  return unwrap(api.PATCH("/api/v1/me/store/page", { body }));
}

export function saveWords(body: {
  tagline?: string | null;
  description?: string | null;
  return_policy_text?: string | null;
}) {
  return unwrap(api.PATCH("/api/v1/me/store/details", { body }));
}

export async function setPicture(which: "cover" | "logo", file: File) {
  const media = await uploadMedia(file);
  return saveDisplay(
    which === "cover" ? { cover_media_id: media.id } : { logo_media_id: media.id },
  );
}

export function productAlerts(productId: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/me/store/products/{product_id}/alerts", {
      params: { path: { product_id: productId } },
      signal,
    }),
  );
}

export function storeReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/stores", { signal }));
}

export function recordStoreViews(productIds: string[]): void {
  if (!productIds.length) return;
  void api
    .POST("/api/v1/market/views", {
      body: { place: "store_page", product_ids: productIds.slice(0, 60) } as never,
      headers: { "X-Device-Key": getDeviceKey() },
    })
    .catch(() => undefined);
}

export function showBusinessPhone(slug: string) {
  return unwrap(
    api.POST("/api/v1/public/stores/{slug}/business-phone", { params: { path: { slug } } }),
  );
}

export function markUseful(ratingId: string, on: boolean) {
  const params = { params: { path: { rating_id: ratingId } } };
  return unwrap(
    on
      ? api.PUT("/api/v1/reviews/{rating_id}/useful", params)
      : api.DELETE("/api/v1/reviews/{rating_id}/useful", params),
  );
}
