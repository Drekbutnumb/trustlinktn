"use client";

import * as React from "react";

import { toApiError, type ApiError } from "@/lib/api/errors";
import { cn } from "@/lib/utils";

import { Button, type ButtonProps } from "./button";

/**
 * Cursor pagination (api map 2.3): the API answers `{items, next_cursor}`; the app
 * passes `next_cursor` back as `?cursor=` with the **same** filters, `null` = end,
 * a bad or stale cursor answers `422 invalid_cursor` = reload from the first page.
 * Keyset lists (`before` + `limit`: orders, audit) fit the same shape: the adapter
 * returns `next_cursor: last.created_at` (or `null` when the page is short).
 *
 *   const notifications = useCursorPagination(
 *     (cursor, signal) => listNotifications({ limit: 20, cursor, signal }),
 *     { key: filter },   // a new key = a new list from the first page
 *   );
 *   …
 *   <LoadMore pagination={notifications} label={t("common.actions.seeAll")} loadingLabel={t("common.status.loading")} />
 *
 * State lives in a small external store (like `src/lib/api/resource.ts`) read
 * through `useSyncExternalStore`, so the hook never sets React state inside an
 * effect and several components can share one pager.
 */
export interface Page<T> {
  items: readonly T[];
  next_cursor?: string | null;
}

export type FetchPage<T> = (cursor: string | null, signal: AbortSignal) => Promise<Page<T>>;

export type PagerStatus = "idle" | "loading" | "ready" | "error";

export interface PagerState<T> {
  /** Identity of the list these items belong to (the filters); `null` when none was given. */
  readonly key: string | number | null;
  readonly items: readonly T[];
  /** First page: `idle` -> `loading` -> `ready` | `error`. */
  readonly status: PagerStatus;
  /** A "load more" request is in flight (the first page is already shown). */
  readonly loadingMore: boolean;
  readonly error: ApiError | null;
  /** Cursor of the next page; `null` = end of the list. */
  readonly cursor: string | null;
  readonly hasMore: boolean;
}

export interface Pager<T> {
  /** The `key` this pager was created for. */
  readonly key: string | number | null;
  getSnapshot(): PagerState<T>;
  getServerSnapshot(): PagerState<T>;
  subscribe(listener: () => void): () => void;
  /** Swap the fetcher (and the dedupe key) without losing the list: callers pass inline closures. */
  setFetch(fetchPage: FetchPage<T>, getKey?: (item: T) => string | number | undefined): void;
  /** Load the first page if nothing was loaded yet (shared with concurrent callers). */
  ensure(): Promise<void>;
  /** Restart from the first page (filters changed, `invalid_cursor`, pull to refresh). */
  reload(): Promise<void>;
  /** Append the next page; no-op at the end or while loading. */
  loadMore(): Promise<void>;
  /** Local edits (an item was deleted / updated) without a round trip. */
  setItems(update: (items: readonly T[]) => readonly T[]): void;
  /** Forget everything and abort what is in flight. */
  reset(): void;
}

export interface PagerOptions<T> {
  /** Identity of the list (filters, tab, id...), kept in the state for render guards. */
  key?: string | number | null;
  /** Drop duplicates that a moving list can send twice (default: by `id` when items have one). */
  getKey?: (item: T) => string | number | undefined;
  /** On `invalid_cursor` while loading more, restart from the first page (default true). */
  reloadOnInvalidCursor?: boolean;
}

function defaultKey<T>(item: T): string | number | undefined {
  if (typeof item === "object" && item !== null && "id" in item) {
    const id = (item as { id: unknown }).id;
    if (typeof id === "string" || typeof id === "number") return id;
  }
  return undefined;
}

function mergeItems<T>(
  current: readonly T[],
  incoming: readonly T[],
  getKey: ((item: T) => string | number | undefined) | undefined,
): readonly T[] {
  if (!getKey) return [...current, ...incoming];
  const seen = new Set<string | number>();
  for (const item of current) {
    const key = getKey(item);
    if (key !== undefined) seen.add(key);
  }
  const fresh = incoming.filter((item) => {
    const key = getKey(item);
    if (key === undefined) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...current, ...fresh];
}

export function createPager<T>(fetchPage: FetchPage<T>, options: PagerOptions<T> = {}): Pager<T> {
  let fetchCurrent = fetchPage;
  let getKey = options.getKey ?? defaultKey;
  const reloadOnInvalidCursor = options.reloadOnInvalidCursor ?? true;
  const IDLE: PagerState<T> = Object.freeze({
    key: options.key ?? null,
    items: Object.freeze([]) as readonly T[],
    status: "idle",
    loadingMore: false,
    error: null,
    cursor: null,
    hasMore: false,
  });
  let state: PagerState<T> = IDLE;
  const listeners = new Set<() => void>();
  let inflight: Promise<void> | null = null;
  let controller: AbortController | null = null;
  // Bumped on reload / reset so a stale response cannot land after a newer list.
  let generation = 0;

  function set(next: Partial<PagerState<T>>) {
    state = Object.freeze({ ...state, ...next });
    for (const l of listeners) l();
  }

  function abort() {
    controller?.abort();
    controller = null;
    inflight = null;
  }

  function request(cursor: string | null, mode: "first" | "more"): Promise<void> {
    abort();
    const gen = ++generation;
    const ctrl = new AbortController();
    controller = ctrl;
    if (mode === "first") set({ status: "loading", error: null, loadingMore: false });
    else set({ loadingMore: true, error: null });

    const promise = fetchCurrent(cursor, ctrl.signal)
      .then((page) => {
        if (gen !== generation) return;
        const nextCursor = page.next_cursor ?? null;
        set({
          status: "ready",
          loadingMore: false,
          error: null,
          items: mode === "first" ? [...page.items] : mergeItems(state.items, page.items, getKey),
          cursor: nextCursor,
          hasMore: nextCursor !== null && page.items.length > 0,
        });
      })
      .catch((error: unknown) => {
        if (gen !== generation) return;
        const apiError = toApiError(error);
        if (apiError.code === "aborted") return;
        if (mode === "more" && reloadOnInvalidCursor && apiError.is("invalid_cursor")) {
          // The list moved under us (api map 2.3): start again from the top.
          void request(null, "first");
          return;
        }
        set({
          status: mode === "first" ? "error" : state.status,
          loadingMore: false,
          error: apiError,
        });
      })
      .finally(() => {
        if (controller === ctrl) {
          controller = null;
          inflight = null;
        }
      });
    inflight = promise;
    return promise;
  }

  return {
    key: options.key ?? null,
    getSnapshot: () => state,
    getServerSnapshot: () => IDLE,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setFetch(next, nextGetKey) {
      fetchCurrent = next;
      getKey = nextGetKey ?? defaultKey;
    },
    ensure() {
      if (state.status !== "idle") return inflight ?? Promise.resolve();
      return request(null, "first");
    },
    reload() {
      return request(null, "first");
    },
    loadMore() {
      if (!state.hasMore || state.loadingMore || state.status !== "ready") {
        return inflight ?? Promise.resolve();
      }
      return request(state.cursor, "more");
    },
    setItems(update) {
      set({ items: update(state.items) });
    },
    reset() {
      abort();
      generation += 1;
      set(IDLE);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Hook                                                                */
/* ------------------------------------------------------------------ */

export interface UseCursorPaginationOptions<T> extends PagerOptions<T> {
  /**
   * Identity of the list (filters, tab, id...). When it changes the list restarts
   * from the first page, because a cursor is bound to its filters (api map 2.3).
   */
  key?: string | number | null;
  /** Load the first page on mount (default true). `false` = wait for `reload()`. */
  enabled?: boolean;
}

export interface CursorPagination<T> extends PagerState<T> {
  /** First page in flight. */
  readonly loading: boolean;
  loadMore(): Promise<void>;
  reload(): Promise<void>;
  setItems(update: (items: readonly T[]) => readonly T[]): void;
}

export function useCursorPagination<T>(
  fetchPage: FetchPage<T>,
  options: UseCursorPaginationOptions<T> = {},
): CursorPagination<T> {
  const { key = null, enabled = true, getKey, reloadOnInvalidCursor } = options;

  const [pager, setPager] = React.useState(() =>
    createPager<T>(fetchPage, { key, getKey, reloadOnInvalidCursor }),
  );
  // A new key = a fresh list: swap the pager during this render (React's "adjust
  // state when a prop changes" pattern); the old one is reset by the effect cleanup.
  if (pager.key !== key) {
    setPager(createPager<T>(fetchPage, { key, getKey, reloadOnInvalidCursor }));
  }

  // Callers pass inline closures over their filters: keep the pager on the latest one.
  React.useEffect(() => {
    pager.setFetch(fetchPage, getKey);
  });

  const state = React.useSyncExternalStore(
    pager.subscribe,
    pager.getSnapshot,
    pager.getServerSnapshot,
  );

  React.useEffect(() => {
    if (!enabled) return;
    void pager.ensure();
    return () => pager.reset();
  }, [enabled, pager]);

  return React.useMemo(
    () => ({
      ...state,
      loading: state.status === "loading",
      loadMore: () => pager.loadMore(),
      reload: () => pager.reload(),
      setItems: (update: (items: readonly T[]) => readonly T[]) => pager.setItems(update),
    }),
    [state, pager],
  );
}

/* ------------------------------------------------------------------ */
/* "Load more" control                                                 */
/* ------------------------------------------------------------------ */

export interface LoadMoreProps extends Omit<React.ComponentProps<"div">, "children"> {
  pagination: Pick<PagerState<unknown>, "hasMore" | "loadingMore" | "error" | "status"> & {
    loadMore(): Promise<void>;
  };
  /** Button text (e.g. `t("common.actions.seeAll")` or a dedicated "Charger plus"). */
  label: React.ReactNode;
  /** Text while a page loads (`t("common.status.loading")`). */
  loadingLabel?: React.ReactNode;
  /** Shown once (a muted line) when the list is complete; nothing when omitted. */
  endLabel?: React.ReactNode;
  /** Shown when the last request failed, with the button becoming "retry" (`t("common.actions.retry")`). */
  errorLabel?: React.ReactNode;
  retryLabel?: React.ReactNode;
  /** Load the next page by itself when the control scrolls into view (feeds). */
  auto?: boolean;
  buttonProps?: Omit<ButtonProps, "onClick" | "loading" | "children">;
}

/**
 * The "load more" row under a list: outline button (46px), spinner + loading
 * text while fetching, a retry after an error, an optional end line. Never shows
 * page numbers (the API has none).
 */
export function LoadMore({
  pagination,
  label,
  loadingLabel,
  endLabel,
  errorLabel,
  retryLabel,
  auto = false,
  buttonProps,
  className,
  ...props
}: LoadMoreProps) {
  const { hasMore, loadingMore, error, status, loadMore } = pagination;
  const ref = React.useRef<HTMLDivElement>(null);
  const failed = status === "ready" && error !== null;

  React.useEffect(() => {
    if (!auto || !hasMore || loadingMore || failed) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMore();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [auto, hasMore, loadingMore, failed, loadMore]);

  if (status !== "ready") return null;

  if (!hasMore) {
    if (!endLabel) return null;
    return (
      <div
        ref={ref}
        data-slot="load-more"
        data-state="end"
        className={cn("py-3 text-center text-[12.5px] text-faint", className)}
        {...props}
      >
        {endLabel}
      </div>
    );
  }

  return (
    <div
      ref={ref}
      data-slot="load-more"
      data-state={failed ? "error" : loadingMore ? "loading" : "idle"}
      className={cn("flex flex-col items-center gap-2 py-3", className)}
      {...props}
    >
      {failed && errorLabel ? (
        <p role="alert" className="m-0 text-center text-[13px] text-red-text">
          {errorLabel}
        </p>
      ) : null}
      <Button
        variant="outline"
        size="lg"
        className="w-full sm:w-auto sm:min-w-[220px]"
        {...buttonProps}
        loading={loadingMore}
        onClick={() => void loadMore()}
      >
        {loadingMore ? (loadingLabel ?? label) : failed ? (retryLabel ?? label) : label}
      </Button>
    </div>
  );
}
