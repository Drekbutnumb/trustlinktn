import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { appendCards, cardsToLookUp, pagesOf } from "./logic";
import { listDirectory, type DirectoryCard } from "./web/api";
import { PAGE_SIZE } from "./web/data";
import { useStorePages } from "./web/hooks";
import { filterKey, type Filters } from "./web/rules";

export interface DirectoryList {
  status: "loading" | "error" | "ready";
  items: DirectoryCard[];
  next: string | null;
  more: "idle" | "loading" | "error";
}

const LOADING: DirectoryList = { status: "loading", items: [], next: null, more: "idle" };

export function useDirectory(filters: Filters) {
  const [round, setRound] = useState(0);
  const key = `${filterKey(filters)}#${round}`;
  const [state, setState] = useState<DirectoryList & { key: string }>({ ...LOADING, key: "" });
  const [refreshing, setRefreshing] = useState(false);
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
    } finally {
      setRefreshing(false);
    }
  }, [filters, key]);

  const retry = useCallback(() => setRound((n) => n + 1), []);

  const looked = useStorePages(cardsToLookUp(list.items));
  const pages = useMemo(() => pagesOf(list.items, looked), [list.items, looked]);

  return { list, pages, refreshing, loadMore, refresh, retry };
}
