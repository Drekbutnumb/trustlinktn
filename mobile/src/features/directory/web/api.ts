// SYNCED FROM frontend/src/features/directory/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The directory's calls, all public (no sign-in; a token only fills `viewer`):
 * - `GET /directory/stores`: verified stores whose owner published a trust card (opt-in), filtered
 *   by community, platform or name, in a neutral order (never by claims), paged by `next_cursor`;
 * - `GET /public/stores/by-profile/{id}`: where a card's store page is (its short name and name);
 * - `GET /communities`: the communities of the filter (the module can be off: then no filter).
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

import { queryOf, type Filters } from "./rules";

type Schemas = components["schemas"];

export type DirectoryCard = Schemas["StoreCardOut"];
export type DirectoryCommunity = Pick<Schemas["CommunityOut"], "slug" | "name" | "archived">;

export function listDirectory(
  filters: Filters,
  cursor: string | null,
  limit: number,
  signal?: AbortSignal,
) {
  return unwrap(
    api.GET("/api/v1/directory/stores", {
      params: { query: queryOf(filters, cursor, limit) },
      signal,
    }),
  );
}

export interface StorePageRef {
  slug: string;
  name: string | null;
}

/** A store's page, by its profile id; null when it has none (the card then leads to Vérifier). */
export async function storePageOf(profileId: string): Promise<StorePageRef | null> {
  try {
    const out = await unwrap(
      api.GET("/api/v1/public/stores/by-profile/{profile_id}", {
        params: { path: { profile_id: profileId } },
      }),
    );
    return { slug: out.slug, name: out.name ?? null };
  } catch {
    return null;
  }
}

/** The communities to filter by; none when the module is off or the call fails. */
export async function listCommunities(signal?: AbortSignal): Promise<DirectoryCommunity[]> {
  try {
    const list = await unwrap(api.GET("/api/v1/communities", { signal }));
    return list.filter((c) => !c.archived);
  } catch {
    return [];
  }
}
