// SYNCED FROM frontend/src/features/saved/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The saved page's calls (build map SAV-1…4; contract `docs/contracts/section-8c-saved.md`): her
 * saved things of every kind with what changed since, lists and notes, "seen", saved searches; a
 * store's "Prix à suivre" and "Chez vous". Private to her.
 */
import { api, unwrap } from "@/lib/api";

export type SavedKind = "all" | "product" | "post" | "dispute" | "store" | "search";

/** One page of her saved things; `cursor` is the last page's `next_cursor` ("Voir plus"). */
export const savedItems = (
  q: {
    kind: SavedKind;
    list?: string | null;
    q?: string;
    cursor?: string | null;
    limit?: number;
  },
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/me/saved/items", {
      params: {
        query: {
          kind: q.kind,
          list: q.list ?? undefined,
          q: q.q || undefined,
          cursor: q.cursor ?? undefined,
          limit: q.limit ?? undefined,
        } as never,
      },
      signal,
    }),
  );
export type SavedPage = Awaited<ReturnType<typeof savedItems>>;

export const updateSaved = (
  type: string,
  id: string,
  body: { note?: string | null; list_id?: string | null; alert_price?: boolean },
) =>
  unwrap(
    api.PUT("/api/v1/me/saved/items/{type}/{ident}", {
      params: { path: { type: type as never, ident: id } },
      body: body as never,
    }),
  );

/** Takes it off: a saved search through its own route, the rest through the page's. */
export const unsave = (type: string, id: string) =>
  type === "search"
    ? unwrap(
        api.DELETE("/api/v1/me/saved/searches/{search_id}", {
          params: { path: { search_id: id } },
        }),
      )
    : unwrap(
        api.DELETE("/api/v1/me/saved/items/{type}/{ident}", {
          params: { path: { type: type as never, ident: id } },
        }),
      );

/**
 * "Annuler" after a removal: saved again through the path each kind already has (a product's save,
 * a post's "save" reaction, following the dispute or the store).
 */
export async function saveAgain(type: string, id: string): Promise<void> {
  if (type === "product") {
    await unwrap(
      api.PUT("/api/v1/market/products/{product_id}/save", {
        params: { path: { product_id: id } },
      }),
    );
  } else if (type === "post") {
    await unwrap(
      api.PUT("/api/v1/posts/{post_id}/reactions/{kind}", {
        params: { path: { post_id: id, kind: "save" } },
      }),
    );
  } else if (type === "dispute") {
    await unwrap(
      api.PUT("/api/v1/public/disputes/{case_number}/follow", {
        params: { path: { case_number: id } },
      }),
    );
  } else if (type === "store") {
    await unwrap(
      api.PUT("/api/v1/stores/{profile_id}/follow", { params: { path: { profile_id: id } } }),
    );
  }
}

/** "Annuler" after a saved search was taken off: the same words and filters, saved again. */
export const saveSearchAgain = (s: {
  query: Record<string, unknown>;
  name: string | null;
  alert_new: boolean;
}) =>
  unwrap(
    api.POST("/api/v1/me/saved/searches", {
      body: {
        query: Object.fromEntries(
          Object.entries(s.query).filter(([, v]) => v !== null && v !== undefined),
        ),
        name: s.name ?? undefined,
        alert_new: s.alert_new,
      } as never,
    }),
  );

/** A saved search: renamed, its alert switched, a private note (only what is sent changes). */
export const updateSearch = (
  id: string,
  body: { name?: string | null; alert_new?: boolean; note?: string | null },
) =>
  unwrap(
    api.PATCH("/api/v1/me/saved/searches/{search_id}", {
      params: { path: { search_id: id } },
      body,
    }),
  );

export const markSeen = (keys?: string[]) =>
  unwrap(api.POST("/api/v1/me/saved/seen", { body: { keys: keys ?? [] } as never }));

export const createList = (name: string) =>
  unwrap(api.POST("/api/v1/me/saved/lists", { body: { name } as never }));

/** Rename a list. */
export const renameList = (id: string, name: string) =>
  unwrap(
    api.PATCH("/api/v1/me/saved/lists/{list_id}", {
      params: { path: { list_id: id } },
      body: { name } as never,
    }),
  );

/** Delete a list: what was in it goes back to "no list", nothing saved is lost. */
export const deleteList = (id: string) =>
  unwrap(api.DELETE("/api/v1/me/saved/lists/{list_id}", { params: { path: { list_id: id } } }));

export const watchList = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/saved/watch", { signal }));

/** "Chez vous" (a verified store): how many times its products were saved this week, and before. */
export const savesWeek = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/store/saves-week", { signal }));

/** "Retirer tout ce qui n'est plus en vente": the saved products no longer for sale go (soft). */
export const removeGone = () => unwrap(api.DELETE("/api/v1/me/saved/gone"));
