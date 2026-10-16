/**
 * "Ma boutique" data hooks: one loader per screen part (aborted when the screen leaves or its key
 * changes), the section of a tab kept in the address (`?sub=`, as the website's `useSub`), and the
 * words of an error.
 */
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, toApiError, useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";

import { subOf, type DashTabId } from "./shell/dashboard/data";

interface LoadState<T> {
  key: string | null;
  data: T | null;
  error: ApiError | null;
}

/**
 * `const today = useLoad((signal) => getToday(signal), String(round))`: loads on mount and when
 * `key` changes; `reload()` (pull to refresh, after an action) resolves once the answer is in.
 */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, key = "", enabled = true) {
  const [state, setState] = useState<LoadState<T>>({ key: null, data: null, error: null });
  const live = useRef(load);
  useEffect(() => {
    live.current = load;
  });
  const fetchNow = useCallback(
    (signal: AbortSignal, k: string) =>
      live.current(signal).then(
        (data) => {
          if (!signal.aborted) setState({ key: k, data, error: null });
        },
        (e: unknown) => {
          if (!signal.aborted) setState((s) => ({ key: k, data: s.data, error: toApiError(e) }));
        },
      ),
    [],
  );
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    void fetchNow(c.signal, key);
    return () => c.abort();
  }, [fetchNow, key, enabled]);
  const reload = useCallback(
    () => (enabled ? fetchNow(new AbortController().signal, key) : Promise.resolve()),
    [fetchNow, key, enabled],
  );
  return { data: state.data, error: state.error, loading: state.key !== key, reload };
}

/** A signed-in verified store (the gate of "Ma boutique", `has_verified_store`): loaders wait for it. */
export function useIsStore(): boolean {
  const { me } = useMe();
  return me?.verified_store === true;
}

/** The section of a "Ma boutique" tab, kept in the address (`?sub=`) so a link can open it. */
export function useDashSub(tab: DashTabId): { sub: string | null; setSub: (sub: string) => void } {
  const params = useLocalSearchParams<{ sub?: string }>();
  const sub = subOf(tab, typeof params.sub === "string" ? params.sub : null);
  const setSub = useCallback((s: string) => router.setParams({ sub: s }), []);
  return { sub, setSub };
}

/** The words of an error: its code's sentence when the website has one, else the network or
 * generic one. */
export function useErrorText(): (error: unknown) => string {
  const t = useTranslations("errors");
  return useCallback(
    (error: unknown) => {
      const e = toApiError(error);
      const key = `codes.${e.code}`;
      if (t.has(key as "codes.forbidden")) return t(key as "codes.forbidden");
      if (e.status === 0) return t("network");
      return t("generic.text");
    },
    [t],
  );
}
