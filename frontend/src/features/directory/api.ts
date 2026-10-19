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

export async function listCommunities(signal?: AbortSignal): Promise<DirectoryCommunity[]> {
  try {
    const list = await unwrap(api.GET("/api/v1/communities", { signal }));
    return list.filter((c) => !c.archived);
  } catch {
    return [];
  }
}
