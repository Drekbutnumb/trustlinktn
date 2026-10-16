// SYNCED FROM frontend/src/features/checkout-orders/../checkout/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The ordering page's calls (build map ORD-1, ORD-2; contract `docs/contracts/section-7a-orders.md`
 * part A): the basket (one group per store), changing a line, placing the order of one store. No
 * money passes through the site: the order says what to give the delivery person.
 */
import { api, unwrap } from "@/lib/api";

export function getBasket(governorate: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/me/basket", {
      params: { query: governorate ? { governorate } : {} },
      signal,
    }),
  );
}

export type Basket = Awaited<ReturnType<typeof getBasket>>;
export type BasketGroup = Basket["groups"][number];
export type BasketLine = BasketGroup["lines"][number];

export function patchLine(
  id: string,
  body: { options?: Record<string, string>; quantity?: number },
) {
  return unwrap(
    api.PATCH("/api/v1/me/basket/lines/{line_id}", { params: { path: { line_id: id } }, body }),
  );
}

export async function removeLine(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/me/basket/lines/{line_id}", { params: { path: { line_id: id } } }),
  );
}

export interface PlaceOrder {
  store_profile_id: string;
  lines: { product_id: string; options: Record<string, string>; quantity: number }[];
  delivery: {
    mode: string;
    governorate: string | null;
    city: string;
    address: string;
    recipient: string;
    phone2?: string | null;
    note?: string | null;
  };
  consent: boolean;
  commitment: boolean;
  basket_line_ids: string[];
}

export function placeOrder(body: PlaceOrder) {
  return unwrap(api.POST("/api/v1/me/orders/market", { body: body as never }));
}

export type PlacedOrder = Awaited<ReturnType<typeof placeOrder>>;

export function getProduct(id: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/market/products/{product_id}", {
      params: { path: { product_id: id } },
      signal,
    }),
  );
}

/** "Ajouter un autre produit de <boutique>": the store's products on the Marché, newest first. */
export async function getStoreProducts(storeProfileId: string, signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/api/v1/market/products", {
      params: { query: { store: storeProfileId, limit: 24 } },
      signal,
    }),
  );
  return page.items;
}
export type StoreProduct = Awaited<ReturnType<typeof getStoreProducts>>[number];

/** Adds a product to the basket (its options are chosen on this page, in "Le produit"). */
export function addToBasket(productId: string) {
  return unwrap(
    api.PUT("/api/v1/me/basket/lines", {
      body: { product_id: productId, options: {}, quantity: 1 } as never,
    }),
  );
}

/** The store's public page: its shop (address, hours, map) for a pick-up. */
export function getStorePage(slug: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/public/stores/{slug}", { params: { path: { slug } }, signal }));
}
export type StoreShop = NonNullable<Awaited<ReturnType<typeof getStorePage>>["shop"]>;

export function getStoreReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/stores", { signal }));
}

export function getCatalogueReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/catalogue", { signal }));
}
