import { api, unwrap } from "@/lib/api";

export async function storeTierOf(storeProfileId: string, signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/api/v1/market/products", {
      params: { query: { store: storeProfileId, limit: 1 } },
      signal,
    }),
  );
  return page.items[0]?.store.tier ?? null;
}
