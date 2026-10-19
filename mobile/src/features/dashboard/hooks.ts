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

export function useIsStore(): boolean {
  const { me } = useMe();
  return me?.verified_store === true;
}

export function useDashSub(tab: DashTabId): { sub: string | null; setSub: (sub: string) => void } {
  const params = useLocalSearchParams<{ sub?: string }>();
  const sub = subOf(tab, typeof params.sub === "string" ? params.sub : null);
  const setSub = useCallback((s: string) => router.setParams({ sub: s }), []);
  return { sub, setSub };
}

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
