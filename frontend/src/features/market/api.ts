/**
 * The Marché's calls (build map section 6, contract `docs/contracts/section-6-catalogue.md` part B):
 * the listing (neutral sorts, filters, "Voir plus" pages), what arrived lately, the search that turns
 * words into filters, one product's window, its thread, save and "Me prévenir", the reader's
 * governorate. Reading is public; the rest needs an account.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];

export type Card = Schemas["MarketCardOut"];
export type Product = Schemas["MarketProductOut"];
export type Comment = Schemas["MarketCommentOut"];
export type SearchOut = Schemas["MarketSearchOut"];
export type CatalogueReference = Schemas["ProductReferenceOut"];

export interface ListQuery {
  category?: string;
  condition?: string;
  price_min?: number;
  price_max?: number;
  size?: string;
  colour?: string;
  in_stock?: boolean;
  governorate?: string;
  store?: string;
  hashtag?: string;
  sort?: "newest" | "price_asc" | "price_desc";
  cursor?: string | null;
}

export function getProducts(query: ListQuery, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/market/products", { params: { query }, signal }));
}

export function getRecent(governorate: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/market/recent", {
      params: { query: governorate ? { governorate } : {} },
      signal,
    }),
  );
}

export function search(q: string, query: ListQuery, signal?: AbortSignal): Promise<SearchOut> {
  return unwrap(api.GET("/api/v1/market/search", { params: { query: { q, ...query } }, signal }));
}

export function getProduct(id: string, governorate: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/market/products/{product_id}", {
      params: { path: { product_id: id }, query: governorate ? { governorate } : {} },
      signal,
    }),
  );
}

export function getComments(
  id: string,
  filter: "all" | "questions" | "buyers",
  sort: "best" | "new",
  cursor: string | null,
  signal?: AbortSignal,
) {
  return unwrap(
    api.GET("/api/v1/market/products/{product_id}/comments", {
      params: { path: { product_id: id }, query: { filter, sort, cursor } },
      signal,
    }),
  );
}

export function addComment(
  id: string,
  body: { body: string; kind: "comment" | "question"; parent_id?: string | null },
) {
  return unwrap(
    api.POST("/api/v1/market/products/{product_id}/comments", {
      params: { path: { product_id: id } },
      body: { body: body.body, kind: body.kind, parent_id: body.parent_id ?? null },
    }),
  );
}

export async function reactComment(commentId: string, on: boolean): Promise<void> {
  const params = { path: { comment_id: commentId } };
  await unwrap(
    on
      ? api.PUT("/api/v1/market/comments/{comment_id}/reactions/upvote", { params })
      : api.DELETE("/api/v1/market/comments/{comment_id}/reactions/upvote", { params }),
  );
}

export async function saveProduct(id: string, on: boolean): Promise<void> {
  const params = { path: { product_id: id } };
  await unwrap(
    on
      ? api.PUT("/api/v1/market/products/{product_id}/save", { params })
      : api.DELETE("/api/v1/market/products/{product_id}/save", { params }),
  );
}

export async function setAlert(id: string, on: boolean, options?: Record<string, string>) {
  const params = { path: { product_id: id } };
  await unwrap(
    on
      ? api.PUT("/api/v1/market/products/{product_id}/alert", {
          params,
          body: { options: options ?? null },
        })
      : api.DELETE("/api/v1/market/products/{product_id}/alert", { params }),
  );
}

export async function setGovernorate(code: string): Promise<void> {
  await unwrap(api.PUT("/api/v1/me/market/governorate", { body: { code } }));
}

export function getReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/catalogue", { signal }));
}

export function getStoreReference(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/reference/stores", { signal }));
}

/* ---- the basket (ORD-1): one group per store; one store = one order ---- */

export function getBasket(governorate: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/me/basket", {
      params: { query: governorate ? { governorate } : {} },
      signal,
    }),
  );
}

export type Basket = Awaited<ReturnType<typeof getBasket>>;

export function putBasketLine(productId: string, options: Record<string, string>, quantity = 1) {
  return unwrap(
    api.PUT("/api/v1/me/basket/lines", {
      body: { product_id: productId, options, quantity } as never,
    }),
  );
}

export async function removeBasketLine(id: string): Promise<void> {
  await unwrap(
    api.DELETE("/api/v1/me/basket/lines/{line_id}", { params: { path: { line_id: id } } }),
  );
}

/** A private question to the store (MSG-1): opens (or finds) the conversation about this product. */
export function openQuestion(productId: string) {
  return unwrap(api.POST("/api/v1/me/conversations", { body: { product_id: productId } }));
}

/**
 * "Enregistrer la recherche" (SAV-3): the words and filters of this search, kept in "Enregistrés"
 * with an alert on new results. Already saved counts as done.
 */
export async function saveSearch(query: {
  q: string;
  category?: string;
  price_max?: number;
  governorate?: string;
}): Promise<void> {
  const { error, response } = await api.POST("/api/v1/me/saved/searches", {
    body: { query, alert_new: true } as never,
  });
  if (error && response.status !== 409) throw error;
}
