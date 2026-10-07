"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useState } from "react";

import { usePathname, useRouter } from "@/i18n";

import { moveCursor } from "./logic";

/* ---------------------------------------------------------------------------------------------- */
/* Loading                                                                                         */
/* ---------------------------------------------------------------------------------------------- */

export interface Loaded<T> {
  /** The last answer for this key (kept while it reloads after a decision). */
  data: T | undefined;
  error: unknown;
  /** True until the first answer for this key (or its reload) arrived. */
  loading: boolean;
  reload: () => void;
  /** Change the kept answer in place (e.g. after a refreshed link). */
  setData: (fn: (data: T | undefined) => T | undefined) => void;
}

interface LoadState<T> {
  base: string | null;
  full: string | null;
  data?: T;
  error?: unknown;
}

/**
 * Load something for a key (`null` = nothing to load). A new key starts empty; `reload()` keeps the
 * shown answer until the new one arrives, so a queue never blinks after a decision.
 */
export function useLoad<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
): Loaded<T> {
  const [round, setRound] = useState(0);
  const full = key === null ? null : `${key}#${round}`;
  const [state, setState] = useState<LoadState<T>>({ base: null, full: null });
  const run = useEffectEvent((signal: AbortSignal) => fetcher(signal));
  useEffect(() => {
    if (full === null) return;
    const c = new AbortController();
    run(c.signal).then(
      (data) => {
        if (!c.signal.aborted) setState({ base: key, full, data });
      },
      (error: unknown) => {
        if (!c.signal.aborted)
          setState((s) => ({ base: key, full, data: s.base === key ? s.data : undefined, error }));
      },
    );
    return () => c.abort();
  }, [full, key]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const setData = useCallback(
    (fn: (data: T | undefined) => T | undefined) => setState((s) => ({ ...s, data: fn(s.data) })),
    [],
  );
  const same = state.base === key && key !== null;
  return {
    data: same ? state.data : undefined,
    error: state.full === full ? state.error : undefined,
    loading: key !== null && state.full !== full,
    reload,
    setData,
  };
}

/* ---------------------------------------------------------------------------------------------- */
/* The URL: the part and the opened case live there, so a link opens the same case                 */
/* ---------------------------------------------------------------------------------------------- */

export function useUrlParams() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const set = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  const get = useCallback((k: string) => params.get(k), [params]);
  return { get, set };
}

/* ---------------------------------------------------------------------------------------------- */
/* Keyboard                                                                                        */
/* ---------------------------------------------------------------------------------------------- */

/** One key of a decision (the letter is case-insensitive). */
export interface KeyAction {
  key: string;
  run: () => void;
  disabled?: boolean;
}

/** The attribute a queue row carries, so J / K can find and focus it. */
export const ROW_ATTR = "data-queue-row";

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function dialogOpen(): boolean {
  return !!document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]');
}

function rowOf(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[${ROW_ATTR}="${CSS.escape(id)}"]`);
}

/**
 * The queue's keys: J / K move through the list (the row takes the focus), Enter opens it, Esc goes
 * back to the list on a phone, and one letter per decision. Silent while typing or in a dialog.
 */
export function useQueueKeys({
  ids,
  current,
  onOpen,
  onBack,
  actions = [],
  enabled = true,
}: {
  ids: readonly string[];
  current: string | null;
  onOpen: (id: string) => void;
  onBack?: () => void;
  actions?: readonly KeyAction[];
  enabled?: boolean;
}) {
  const handle = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing(e.target) || dialogOpen()) return;
    const key = e.key.toLowerCase();
    const focused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement.getAttribute(ROW_ATTR)
        : null;
    const at = ids.indexOf(focused ?? current ?? "");
    if (key === "j" || key === "k") {
      const next = ids[moveCursor(ids.length, at, key === "j" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      const row = rowOf(next);
      row?.focus();
      row?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (key === "enter") {
      // A focused button or link answers Enter itself.
      if (e.target instanceof HTMLElement && e.target.closest("button, a")) return;
      const id = ids[at];
      if (id) {
        e.preventDefault();
        onOpen(id);
      }
      return;
    }
    if (key === "escape") {
      onBack?.();
      return;
    }
    const action = actions.find((a) => a.key.toLowerCase() === key);
    if (action && !action.disabled) {
      e.preventDefault();
      action.run();
    }
  });
  useEffect(() => {
    if (!enabled) return;
    const on = (e: KeyboardEvent) => handle(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [enabled]);
}

/** A clock that ticks (for ages and link countdowns); stops when the page is hidden. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") setNow(Date.now());
    }, everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}
