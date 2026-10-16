import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { appendCards, cardsToLookUp, pagesOf } from "./logic";
import { listDirectory, type DirectoryCard } from "./web/api";
import { PAGE_SIZE } from "./web/data";
import { useStorePages } from "./web/hooks";
import { filterKey, type Filters } from "./web/rules";

export interface DirectoryList {
  /** The first page: `loading` (nothing on screen yet), `error` (nothing came), `ready`. */
  status: "loading" | "error" | "ready";
  items: DirectoryCard[];
  /** The cursor of the next page (bound to these filters); null at the end of the list. */
  next: string | null;
  /** "Voir plus": idle, asking, or the last try failed (the button says so and tries again). */
  more: "idle" | "loading" | "error";
}

const LOADING: DirectoryList = { status: "loading", items: [], next: null, more: "idle" };

/**
 * The directory's list for these filters (the website's `useCursorPagination` + `LoadMore`): the
 * first page when the filters change (a cursor is bound to its filters), "Voir plus" for the next
 * one (never endless), pull to refresh (the cards stay on screen meanwhile), "Réessayer". With each
 * card's page on TrustLinkTN: its `page_slug`, else asked once per store.
 */
export function useDirectory(filters: Filters) {
  const [round, setRound] = useState(0);
  // the list answers for one set of filters (and one try): another key shows the first page loading
  const key = `${filterKey(filters)}#${round}`;
  const [state, setState] = useState<DirectoryList & { key: string }>({ ...LOADING, key: "" });
  const [refreshing, setRefreshing] = useState(false);
  // one generation per list: a late answer for older filters is dropped
  const generation = useRef(0);

  useEffect(() => {
    const id = ++generation.current;
    const c = new AbortController();
    listDirectory(filters, null, PAGE_SIZE, c.signal).then(
      (page) => {
        if (id !== generation.current) return;
        setState({
          key,
          status: "ready",
          items: page.items,
          next: page.next_cursor ?? null,
          more: "idle",
        });
      },
      () => {
        if (c.signal.aborted || id !== generation.current) return;
        setState({ key, status: "error", items: [], next: null, more: "idle" });
      },
    );
    return () => c.abort();
  }, [filters, key]);

  const list: DirectoryList = state.key === key ? state : LOADING;

  /** "Voir plus": the next page after the cards already shown. */
  const loadMore = useCallback(async () => {
    const cursor = list.next;
    if (!cursor || list.more === "loading") return;
    const id = generation.current;
    setState((s) => ({ ...s, more: "loading" }));
    try {
      const page = await listDirectory(filters, cursor, PAGE_SIZE);
      if (id !== generation.current) return;
      setState((s) => ({
        ...s,
        items: appendCards(s.items, page.items),
        next: page.next_cursor ?? null,
        more: "idle",
      }));
    } catch {
      if (id === generation.current) setState((s) => ({ ...s, more: "error" }));
    }
  }, [filters, list.next, list.more]);

  /** Pull to refresh: the first page again; what is on screen stays when it fails. */
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    setRefreshing(true);
    try {
      const page = await listDirectory(filters, null, PAGE_SIZE);
      if (id === generation.current)
        setState({
          key,
          status: "ready",
          items: page.items,
          next: page.next_cursor ?? null,
          more: "idle",
        });
    } catch {
      // keeps what is on screen
    } finally {
      setRefreshing(false);
    }
  }, [filters, key]);

  /** "Réessayer" after the first page failed: the list loads again. */
  const retry = useCallback(() => setRound((n) => n + 1), []);

  const looked = useStorePages(cardsToLookUp(list.items));
  const pages = useMemo(() => pagesOf(list.items, looked), [list.items, looked]);

  return { list, pages, refreshing, loadMore, refresh, retry };
}
