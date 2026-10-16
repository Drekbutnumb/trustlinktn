// SYNCED FROM frontend/src/features/store-page/../store/hooks.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** A page of one of the store page's lists: its items, the cursor of the next one, and whatever
 * else the first page says (categories, the timeline, the reviews' summary). */
export interface ListPage<T> {
  items: readonly T[];
  next_cursor?: string | null;
}

export interface Pages<T, P extends ListPage<T>> {
  /** The first page's answer (null while it loads; `failed` when it could not be read). */
  first: P | null;
  failed: boolean;
  items: T[];
  hasMore: boolean;
  loadingMore: boolean;
  /** The pagination shape `LoadMore` (components/ui) reads. */
  pagination: {
    hasMore: boolean;
    loadingMore: boolean;
    error: null;
    status: "idle" | "loading" | "ready" | "error";
    loadMore: () => Promise<void>;
  };
}

/**
 * The pages of one list (`{items, next_cursor}`, api map 2.3): the first page when `key` changes
 * (a cursor belongs to its filters), then "Voir plus" appends the next one. The first page's
 * other parts stay (a products answer's categories and month groups, the reviews' summary).
 */
export function usePages<T extends { id?: unknown }, P extends ListPage<T>>(
  load: (cursor: string | null, signal: AbortSignal) => Promise<P>,
  key: string,
  options: { delay?: number; onPage?: (page: P) => void } = {},
): Pages<T, P> {
  const [state, setState] = useState<{
    key: string;
    first: P | null;
    failed: boolean;
    items: T[];
    cursor: string | null;
  }>({ key, first: null, failed: false, items: [], cursor: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const loadRef = useRef(load);
  const onPageRef = useRef(options.onPage);
  useEffect(() => {
    loadRef.current = load;
    onPageRef.current = options.onPage;
  });
  const delay = options.delay ?? 0;

  useEffect(() => {
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      loadRef.current(null, c.signal).then(
        (page) => {
          setState({
            key,
            first: page,
            failed: false,
            items: [...page.items],
            cursor: page.next_cursor ?? null,
          });
          onPageRef.current?.(page);
        },
        () => {
          if (!c.signal.aborted)
            setState({ key, first: null, failed: true, items: [], cursor: null });
        },
      );
    }, delay);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [key, delay]);

  const current = state.key === key ? state : { ...state, first: null, failed: false, items: [] };
  const cursor = state.key === key ? state.cursor : null;

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await loadRef.current(cursor, new AbortController().signal);
      setState((s) => {
        if (s.key !== key) return s;
        const seen = new Set(s.items.map((i) => i.id));
        return {
          ...s,
          items: [...s.items, ...page.items.filter((i) => i.id == null || !seen.has(i.id))],
          cursor: page.next_cursor ?? null,
        };
      });
      onPageRef.current?.(page);
    } catch {
      // the button stays: one more click tries again
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, key, loadingMore]);

  const hasMore = !!cursor;
  return {
    first: current.first,
    failed: current.failed,
    items: current.items,
    hasMore,
    loadingMore,
    pagination: {
      hasMore,
      loadingMore,
      error: null,
      status: current.first ? "ready" : current.failed ? "error" : "loading",
      loadMore,
    },
  };
}

/** A choice kept on this device (the products' view, the cards' size): a convenience only. */
export function useDeviceChoice<T extends string>(
  storageKey: string,
  read: (stored: string | null) => T,
): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return read(window.localStorage.getItem(storageKey));
    } catch {
      return read(null);
    }
  });
  const set = useCallback(
    (next: T) => {
      setValue(next);
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        // private window: the choice lasts for this visit only
      }
    },
    [storageKey],
  );
  return [value, set];
}
