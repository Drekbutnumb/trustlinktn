"use client";

import * as React from "react";

import { toApiError, type ApiError } from "@/lib/api/errors";
import { cn } from "@/lib/utils";

import { Button, type ButtonProps } from "./button";

export interface Page<T> {
  items: readonly T[];
  next_cursor?: string | null;
}

export type FetchPage<T> = (cursor: string | null, signal: AbortSignal) => Promise<Page<T>>;

export type PagerStatus = "idle" | "loading" | "ready" | "error";

export interface PagerState<T> {
  readonly key: string | number | null;
  readonly items: readonly T[];
  readonly status: PagerStatus;
  readonly loadingMore: boolean;
  readonly error: ApiError | null;
  readonly cursor: string | null;
  readonly hasMore: boolean;
}

export interface Pager<T> {
  readonly key: string | number | null;
  getSnapshot(): PagerState<T>;
  getServerSnapshot(): PagerState<T>;
  subscribe(listener: () => void): () => void;
  setFetch(fetchPage: FetchPage<T>, getKey?: (item: T) => string | number | undefined): void;
  ensure(): Promise<void>;
  reload(): Promise<void>;
  loadMore(): Promise<void>;
  setItems(update: (items: readonly T[]) => readonly T[]): void;
  reset(): void;
}

export interface PagerOptions<T> {
  key?: string | number | null;
  getKey?: (item: T) => string | number | undefined;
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

export interface UseCursorPaginationOptions<T> extends PagerOptions<T> {
  key?: string | number | null;
  enabled?: boolean;
}

export interface CursorPagination<T> extends PagerState<T> {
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
  if (pager.key !== key) {
    setPager(createPager<T>(fetchPage, { key, getKey, reloadOnInvalidCursor }));
  }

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

export interface LoadMoreProps extends Omit<React.ComponentProps<"div">, "children"> {
  pagination: Pick<PagerState<unknown>, "hasMore" | "loadingMore" | "error" | "status"> & {
    loadMore(): Promise<void>;
  };
  label: React.ReactNode;
  loadingLabel?: React.ReactNode;
  endLabel?: React.ReactNode;
  errorLabel?: React.ReactNode;
  retryLabel?: React.ReactNode;
  auto?: boolean;
  buttonProps?: Omit<ButtonProps, "onClick" | "loading" | "children">;
}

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
