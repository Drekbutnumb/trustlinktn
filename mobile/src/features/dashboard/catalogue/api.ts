import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];

export type Reference = Schemas["ProductReferenceOut"];
export type Product = Schemas["ProductOut"];
export type ProductPatch = Schemas["ProductPatchIn"];
export type ProductRows = Schemas["ProductPage"];
export type ProductRow = ProductRows["items"][number];

export function limitOf(ref: Reference, key: string, fallback: number): number {
  const v = (ref.limits as Record<string, unknown>)[key];
  return typeof v === "number" ? v : fallback;
}

export function getReference(signal?: AbortSignal): Promise<Reference> {
  return unwrap(api.GET("/api/v1/reference/catalogue", { signal }));
}

export function getStoreReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/stores", { signal }));
}

export function listProducts(
  query: { status?: string; category?: string; q?: string; cursor?: string | null },
  signal?: AbortSignal,
): Promise<ProductRows> {
  return unwrap(api.GET("/api/v1/me/store/products", { params: { query }, signal }));
}

export function createProduct(categoryCode: string): Promise<Product> {
  return unwrap(api.POST("/api/v1/me/store/products", { body: { category_code: categoryCode } }));
}

export function getProduct(id: string, signal?: AbortSignal): Promise<Product> {
  return unwrap(
    api.GET("/api/v1/me/store/products/{product_id}", {
      params: { path: { product_id: id } },
      signal,
    }),
  );
}

export function patchProduct(id: string, body: ProductPatch): Promise<Product> {
  return unwrap(
    api.PATCH("/api/v1/me/store/products/{product_id}", {
      params: { path: { product_id: id } },
      body,
    }),
  );
}

export function putVariants(
  id: string,
  variants: { options: Record<string, string>; stock: number }[],
): Promise<Product> {
  return unwrap(
    api.PUT("/api/v1/me/store/products/{product_id}/variants", {
      params: { path: { product_id: id } },
      body: { variants },
    }),
  );
}

export function addPhoto(id: string, mediaId: string): Promise<Product> {
  return unwrap(
    api.POST("/api/v1/me/store/products/{product_id}/photos", {
      params: { path: { product_id: id } },
      body: { media_id: mediaId },
    }),
  );
}

export function removePhoto(id: string, mediaId: string): Promise<Product> {
  return unwrap(
    api.DELETE("/api/v1/me/store/products/{product_id}/photos/{media_id}", {
      params: { path: { product_id: id, media_id: mediaId } },
    }),
  );
}

export function publish(id: string, releaseAt: string | null): Promise<Product> {
  return unwrap(
    api.POST("/api/v1/me/store/products/{product_id}/publish", {
      params: { path: { product_id: id } },
      body: { release_at: releaseAt },
    }),
  );
}

export function pause(id: string, on: boolean): Promise<Product> {
  const params = { path: { product_id: id } };
  return unwrap(
    on
      ? api.POST("/api/v1/me/store/products/{product_id}/pause", { params })
      : api.POST("/api/v1/me/store/products/{product_id}/resume", { params }),
  );
}

export async function removeProduct(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/me/store/products/{product_id}", {
      params: { path: { product_id: id } },
    }),
  );
}

export type ProductCreate = Schemas["ProductCreateIn"];
export type ProductEvents = Schemas["ProductEventPage"];
export type Original = Schemas["OriginalOut"];
export type OriginalRegistered = Schemas["RegisterOut"];

export function createProductWith(body: ProductCreate): Promise<Product> {
  return unwrap(api.POST("/api/v1/me/store/products", { body }));
}

export function reorderPhotos(id: string, mediaIds: string[]): Promise<Product> {
  return unwrap(
    api.PUT("/api/v1/me/store/products/{product_id}/photos/order", {
      params: { path: { product_id: id } },
      body: { media_ids: mediaIds },
    }),
  );
}

export function productEvents(
  id: string,
  cursor?: string | null,
  signal?: AbortSignal,
): Promise<ProductEvents> {
  return unwrap(
    api.GET("/api/v1/me/store/products/{product_id}/events", {
      params: { path: { product_id: id }, query: { cursor: cursor ?? undefined } },
      signal,
    }),
  );
}

export function draftText(title: string, notes: string | null) {
  return unwrap(api.POST("/api/v1/ai/post-caption", { body: { title, notes } }));
}

export function listOriginals(signal?: AbortSignal): Promise<Original[]> {
  return unwrap(api.GET("/api/v1/stores/originals", { signal }));
}

export function registerOriginal(evidenceId: string): Promise<OriginalRegistered> {
  return unwrap(api.POST("/api/v1/stores/originals", { body: { evidence_id: evidenceId } }));
}
