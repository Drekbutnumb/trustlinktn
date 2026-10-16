"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { usePathname, useRouter } from "@/i18n";
import { ApiError, toApiError } from "@/lib/api";

import { getAdminUser } from "../api";
import { isTypingTarget, shortId } from "../data";

export type LoadStatus = "loading" | "ready" | "error";

// "Actualiser" (the toolbar, R): every read of the section asks again, its answer stays on screen.
let refreshRound = 0;
const refreshListeners = new Set<() => void>();

/** Ask every read of the page again (the toolbar's "Actualiser"). */
export function refreshAll(): void {
  refreshRound += 1;
  refreshListeners.forEach((l) => l());
}

function onRefresh(listener: () => void): () => void {
  refreshListeners.add(listener);
  return () => refreshListeners.delete(listener);
}

/** Run `run` when the page is refreshed (reads that do not go through useLoad). */
export function useOnRefresh(run: () => void): void {
  const ref = useRef(run);
  useEffect(() => {
    ref.current = run;
  });
  useEffect(() => onRefresh(() => ref.current()), []);
}

function useRefreshRound(): number {
  return useSyncExternalStore(
    onRefresh,
    () => refreshRound,
    () => 0,
  );
}

export interface Loaded<T> {
  data: T | null;
  status: LoadStatus;
  error: ApiError | null;
  /** Ask again (after a decision); the old data stays on screen meanwhile. */
  reload: () => void;
  /** Put the API's answer in place without asking again. */
  setData: (update: T | ((prev: T | null) => T)) => void;
}

/**
 * One API read with its state: loading, ready, error (the API's envelope). `key` changes = a new
 * read; `enabled` false = nothing asked (a moderator on an administrator's part).
 */
export function useLoad<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  key: string,
  enabled = true,
): Loaded<T> {
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    status: LoadStatus;
    error: ApiError | null;
  }>(() => ({ key, data: null, status: "loading", error: null }));
  const [round, setRound] = useState(0);
  const pageRound = useRefreshRound();
  const fetchRef = useRef(fetcher);
  useEffect(() => {
    fetchRef.current = fetcher;
  });
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    fetchRef.current(c.signal).then(
      (data) => setState({ key, data, status: "ready", error: null }),
      (e: unknown) => {
        if (c.signal.aborted) return;
        setState((s) => ({
          key,
          data: s.key === key ? s.data : null,
          status: "error",
          error: toApiError(e),
        }));
      },
    );
    return () => c.abort();
  }, [key, round, pageRound, enabled]);
  const fresh = state.key === key;
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const setData = useCallback(
    (update: T | ((prev: T | null) => T)) =>
      setState((s) => ({
        ...s,
        status: "ready",
        error: null,
        data: typeof update === "function" ? (update as (p: T | null) => T)(s.data) : (update as T),
      })),
    [],
  );
  return {
    data: fresh ? state.data : null,
    status: fresh ? state.status : "loading",
    error: fresh ? state.error : null,
    reload,
    setData,
  };
}

/** The section's place in the address (`?part=&id=&list=…`), so a link opens the same thing. */
export function useQueryState() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = useCallback((name: string) => params.get(name), [params]);
  const set = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      }
      const q = next.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  return { get, set };
}

/**
 * Single keys for a part (J, K, Enter, /, R…): never while typing in a field or while a dialog is
 * open, never with Ctrl / Alt / Cmd (those belong to the browser). The handlers may change on
 * every render.
 */
export function useKeys(handlers: Readonly<Record<string, (() => void) | undefined>>) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const run = ref.current[key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** "Now", refreshed every 30 s, for the ages of a list (never read during render twice). */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

// The names of the people in the log, asked once per account for the whole page.
type Who = { name: string | null; role: string };
const names = new Map<string, Promise<Who | null>>();

function nameOf(id: string): Promise<Who | null> {
  let p = names.get(id);
  if (!p) {
    p = getAdminUser(id).then(
      (u) => ({ name: u.display_name ?? null, role: u.role }),
      () => null,
    );
    names.set(id, p);
  }
  return p;
}

/**
 * The names of some accounts (staff mostly), id -> name; an account without a public name reads
 * as its role and the start of its id ("Administrateur 01a116f3"). Missing while they load.
 */
export function useAccountNames(
  ids: readonly (string | null | undefined)[],
): Record<string, string> {
  const t = useTranslations("modSystem.audit");
  const [found, setFound] = useState<Record<string, Who>>({});
  const wanted = [...new Set(ids.filter((x): x is string => !!x))].sort().join(",");
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    for (const id of wanted.split(",")) {
      void nameOf(id).then((who) => {
        if (live && who) setFound((f) => (f[id] === who ? f : { ...f, [id]: who }));
      });
    }
    return () => {
      live = false;
    };
  }, [wanted]);
  return Object.fromEntries(
    Object.entries(found).map(([id, who]) => [
      id,
      who.name ?? t("accountOf", { role: who.role, id: shortId(id) }),
    ]),
  );
}
