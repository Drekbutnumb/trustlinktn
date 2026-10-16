import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import { getFeed, type DisputeCard } from "./web/api";
import { countNewer } from "./web/feed-api";
import { NEW_POLL_MS } from "./web/litiges-data";
import { newestOf } from "./web/litiges-rules";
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
 *
 * While `watch` is on (the screen is shown) and the app is in front, the first page is read again
 * every minute (`NEW_POLL_MS`, as on the website) to count the disputes not on screen that moved
 * after the newest card shown: `newCount`, the "N nouveaux litiges" button.
 */
export function useFeed(tab: FeedTab, platform: PlatformFilter, watch = false) {
  const [attempt, setAttempt] = useState(0);
  const key = `${tab}|${platform}|${attempt}`;
  const [page, setPage] = useState<Page | null>(null);
  const [more, setMore] = useState(false);
  // newer disputes counted for the query on screen
  const [fresh, setFresh] = useState<{ key: string; n: number } | null>(null);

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

  // "N nouveaux litiges": the first page read again now and then, while the feed is shown
  useEffect(() => {
    if (!watch || status !== "ready") return;
    const shown = {
      cases: new Set(items.map((c) => c.case_number)),
      newest: newestOf(items.map((c) => ({ at: c.activity_at }))),
    };
    let controller: AbortController | null = null;
    const timer = setInterval(() => {
      if (AppState.currentState !== "active") return;
      controller?.abort();
      controller = new AbortController();
      countNewer(tab, platform, shown, controller.signal).then(
        (n) => setFresh({ key, n }),
        () => undefined,
      );
    }, NEW_POLL_MS);
    return () => {
      clearInterval(timer);
      controller?.abort();
    };
  }, [watch, status, items, tab, platform, key]);
  const newCount = fresh?.key === key ? fresh.n : 0;

  const refresh = useCallback(async () => {
    try {
      const p = await getFeed(tab, platform, null);
      setPage({ key, status: "ready", items: p.items, next: p.next });
      setFresh(null);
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

  return { status, items, next, more, newCount, refresh, loadMore, retry };
}
