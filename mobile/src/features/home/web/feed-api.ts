// SYNCED FROM frontend/src/features/home/feed-api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Litiges view's own calls (website holes 2026-10-16), apart from `api.ts`: the stores the reader
 * follows (the cards' "Suivre la boutique"), her newest claim draft ("Reprendre le brouillon"), and
 * the first page of the feed read again to count what is new ("N nouveaux litiges"). Every call goes
 * through the typed client; errors are the shared `ApiError`.
 */
import { api, unwrap } from "@/lib/api";

import { getFeed } from "./api";
import { FOLLOWED_PAGES } from "./litiges-data";
import { newerThan } from "./litiges-rules";
import type { FeedTab, PlatformFilter } from "./types";

/** The ids (store profiles) the reader follows, read once: a few pages of 50 at most. */
export async function getFollowedStoreIds(signal?: AbortSignal): Promise<Set<string>> {
  const ids = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < FOLLOWED_PAGES; page += 1) {
    const out = await unwrap(
      api.GET("/api/v1/me/following/stores", {
        params: { query: { limit: 50, cursor } },
        signal,
      }),
    );
    for (const s of out.items) ids.add(s.profile_id);
    if (!out.next_cursor) break;
    cursor = out.next_cursor;
  }
  return ids;
}

/** Her newest claim draft (last saved first), or null: the claim menu's "Reprendre le brouillon". */
export async function getNewestDraft(
  signal?: AbortSignal,
): Promise<{ id: string; savedAt: string } | null> {
  const drafts = await unwrap(api.GET("/api/v1/me/claim-drafts", { signal }));
  const newest = drafts[0];
  return newest ? { id: newest.id, savedAt: newest.updated_at } : null;
}

/**
 * How many disputes of the first page are newer than the feed on screen (not on it, moved after
 * its newest card): the "N nouveaux litiges" button.
 */
export async function countNewer(
  tab: FeedTab,
  platform: PlatformFilter,
  shown: { cases: ReadonlySet<string>; newest: string | null },
  signal?: AbortSignal,
): Promise<number> {
  const page = await getFeed(tab, platform, null, signal);
  return newerThan(
    page.items.map((c) => ({ caseNumber: c.case_number, at: c.activity_at })),
    shown,
  );
}
