// SYNCED FROM frontend/src/features/saved/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The saved page's calls (build map SAV-1…4; contract `docs/contracts/section-8c-saved.md`): her
 * saved things of every kind with what changed since, lists and notes, "seen", saved searches; a
 * store's "Prix à suivre". Private to her.
 */
import { api, unwrap } from "@/lib/api";

export type SavedKind = "all" | "product" | "post" | "dispute" | "store" | "search";

export const savedItems = (
  q: { kind: SavedKind; list?: string | null; q?: string },
  signal?: AbortSignal,
) =>
  unwrap(
    api.GET("/api/v1/me/saved/items", {
      params: { query: { kind: q.kind, list: q.list ?? undefined, q: q.q || undefined } as never },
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

export const unsave = (type: string, id: string) =>
  unwrap(
    api.DELETE("/api/v1/me/saved/items/{type}/{ident}", {
      params: { path: { type: type as never, ident: id } },
    }),
  );

export const markSeen = (keys?: string[]) =>
  unwrap(api.POST("/api/v1/me/saved/seen", { body: { keys: keys ?? [] } as never }));

export const createList = (name: string) =>
  unwrap(api.POST("/api/v1/me/saved/lists", { body: { name } as never }));

export const watchList = (signal?: AbortSignal) =>
  unwrap(api.GET("/api/v1/me/saved/watch", { signal }));

/** "Retirer tout ce qui n'est plus en vente": the saved products no longer for sale go (soft). */
export const removeGone = () => unwrap(api.DELETE("/api/v1/me/saved/gone"));
