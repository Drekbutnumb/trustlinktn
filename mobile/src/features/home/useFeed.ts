import { useCallback, useEffect, useMemo, useState } from "react";

import { getFeed, type DisputeCard } from "./web/api";
import type { FeedTab, PlatformFilter } from "./web/types";

export type FeedStatus = "loading" | "error" | "ready";

interface Page {
  key: string;
  status: "ready" | "error";
  items: DisputeCard[];
  next: string | null;
}

/**
 * The public disputes of one tab and platform, page by page (the website's `DisputesFeed` load):
 * another query is "loading" until it lands; `refresh()` reloads the first page in place (pull to
 * refresh keeps the cards on screen); `loadMore()` appends the next page (infinite scroll).
 */
export function useFeed(tab: FeedTab, platform: PlatformFilter) {
  const [attempt, setAttempt] = useState(0);
  const key = `${tab}|${platform}|${attempt}`;
  const [page, setPage] = useState<Page | null>(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getFeed(tab, platform, null, controller.signal).then(
      (p) => setPage({ key, status: "ready", items: p.items, next: p.next }),
      () => {
        if (!controller.signal.aborted) setPage({ key, status: "error", items: [], next: null });
      },
    );
    return () => controller.abort();
  }, [key, tab, platform]);

  const status: FeedStatus = page?.key !== key ? "loading" : page.status;
  const items = useMemo(() => (page?.key === key ? page.items : []), [page, key]);
  const next = page?.key === key ? page.next : null;

  const refresh = useCallback(async () => {
    try {
      const p = await getFeed(tab, platform, null);
      setPage({ key, status: "ready", items: p.items, next: p.next });
    } catch {
      // keeps the cards already on screen
    }
  }, [key, tab, platform]);

  const loadMore = useCallback(async () => {
    if (!next || more) return;
    setMore(true);
    try {
      const p = await getFeed(tab, platform, next);
      setPage((prev) =>
        prev && prev.key === key
          ? {
              ...prev,
              items: [
                ...prev.items,
                ...p.items.filter((c) => !prev.items.some((o) => o.case_number === c.case_number)),
              ],
              next: p.next,
            }
          : prev,
      );
    } catch {
      // the next scroll to the end tries again
    } finally {
      setMore(false);
    }
  }, [next, more, tab, platform, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { status, items, next, more, refresh, loadMore, retry };
}
