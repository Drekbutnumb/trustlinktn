// SYNCED FROM frontend/src/features/dashboard/../catalogue/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Ma boutique › Produits" calls (build map section 6, contract `docs/contracts/section-6-catalogue.md`
 * part A): the catalogue's lists, the store's products (drafts autosave with PATCH), the stock grid,
 * photos, publishing (now, later, or a moderator first for a sensitive category), pause and remove.
 * Only a verified store gets here.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];

export type Reference = Schemas["ProductReferenceOut"];
export type Product = Schemas["ProductOut"];
export type ProductPatch = Schemas["ProductPatchIn"];
export type ProductRows = Schemas["ProductPage"];
export type ProductRow = ProductRows["items"][number];

/** The settings the window follows (`limits` of `GET /reference/catalogue`). */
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
