import { api, unwrap } from "@/lib/api";

import { getFeed } from "./api";
import { FOLLOWED_PAGES } from "./litiges-data";
import { newerThan } from "./litiges-rules";
import type { FeedTab, PlatformFilter } from "./types";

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

export async function getNewestDraft(
  signal?: AbortSignal,
): Promise<{ id: string; savedAt: string } | null> {
  const drafts = await unwrap(api.GET("/api/v1/me/claim-drafts", { signal }));
  const newest = drafts[0];
  return newest ? { id: newest.id, savedAt: newest.updated_at } : null;
}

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
