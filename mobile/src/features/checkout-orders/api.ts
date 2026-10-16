/**
 * The phone's own calls around the basket. The website's calls come synced (`./checkout/api.ts`,
 * `./orders/api.ts`); this only adds what the website keeps inside its market feature's components.
 */
import { api, unwrap } from "@/lib/api";

/**
 * A store's level (its evidence tier) for the basket: the basket answer names the store but carries
 * no tier, so, as the website's basket does, it is read from the store's first Marché card
 * (`GET /market/products?store=&limit=1`); null when the store has no card to read it from.
 */
export async function storeTierOf(storeProfileId: string, signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/api/v1/market/products", {
      params: { query: { store: storeProfileId, limit: 1 } },
      signal,
    }),
  );
  return page.items[0]?.store.tier ?? null;
}
