/**
 * The profile's lists, a page at a time (the website's `useCursorPagination`): the first page when
 * `key` changes (a cursor belongs to its list), then "Voir plus" appends the next one, without the
 * rows already shown. A failed first page reads as an empty list, as on the website; a failed
 * next page says so and leaves "Voir plus" for another try.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export interface Page<T> {
  items: readonly T[];
  next_cursor?: string | null;
}

export interface Paged<T> {
  /** null while the first page loads; [] when it failed. */
  rows: T[] | null;
  hasMore: boolean;
  loadingMore: boolean;
  /** The last "Voir plus" failed. */
  moreFailed: boolean;
  loadMore: () => Promise<void>;
}

export function usePaged<T extends Record<string, unknown>>(
  load: (cursor: string | null, signal: AbortSignal) => Promise<Page<T>>,
  key: string,
): Paged<T> {
  const [state, setState] = useState<{ key: string; rows: T[] | null; cursor: string | null }>({
    key,
    rows: null,
    cursor: null,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    const c = new AbortController();
    loadRef.current(null, c.signal).then(
      (page) => {
        if (!c.signal.aborted)
          setState({ key, rows: [...page.items], cursor: page.next_cursor ?? null });
      },
      () => {
        if (!c.signal.aborted) setState({ key, rows: [], cursor: null });
      },
    );
    return () => c.abort();
  }, [key]);

  const current = state.key === key ? state : { key, rows: null, cursor: null };

  const loadMore = useCallback(async () => {
    const cursor = state.key === key ? state.cursor : null;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await loadRef.current(cursor, new AbortController().signal);
      setState((s) => {
        if (s.key !== key) return s;
        const seen = new Set((s.rows ?? []).map((r) => r.id));
        return {
          ...s,
          rows: [...(s.rows ?? []), ...page.items.filter((r) => r.id == null || !seen.has(r.id))],
          cursor: page.next_cursor ?? null,
        };
      });
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }, [state, key, loadingMore]);

  return {
    rows: current.rows,
    hasMore: !!current.cursor,
    loadingMore,
    moreFailed,
    loadMore,
  };
}
