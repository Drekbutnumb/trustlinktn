"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { toApiError, type ApiError } from "@/lib/api";

import { shortcutFor, type KeyAction, type Part } from "./data";

/** A queue the API returns whole (no cursor): its rows, its error, when it was loaded. */
export interface Queue<T> {
  rows: T[] | null;
  error: ApiError | null;
  loading: boolean;
  /** `Date.now()` of the last answer: ages are counted from it. */
  at: number;
  reload: () => void;
  /** Takes a decided row out at once (the API confirmed it), before the reload answers. */
  drop: (test: (row: T) => boolean) => void;
}

/**
 * Loads a list once, again on `reload()`. The answer carries the round it answers, so "loading"
 * is derived (no state set inside the effect) and a late answer never replaces a newer one.
 */
export function useQueue<T>(
  fetchAll: (signal: AbortSignal) => Promise<T[]>,
  enabled = true,
): Queue<T> {
  const [round, setRound] = useState(0);
  const [res, setRes] = useState<{
    round: number;
    rows: T[] | null;
    error: ApiError | null;
    at: number;
  } | null>(null);
  const fetchRef = useRef(fetchAll);
  useEffect(() => {
    fetchRef.current = fetchAll;
  });

  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    fetchRef.current(c.signal).then(
      (rows) => setRes({ round, rows, error: null, at: Date.now() }),
      (e: unknown) => {
        if (c.signal.aborted) return;
        setRes((prev) => ({
          round,
          rows: prev?.rows ?? null,
          error: toApiError(e),
          at: prev?.at ?? Date.now(),
        }));
      },
    );
    return () => c.abort();
  }, [round, enabled]);

  const reload = useCallback(() => setRound((n) => n + 1), []);
  const drop = useCallback(
    (test: (row: T) => boolean) =>
      setRes((prev) => (prev?.rows ? { ...prev, rows: prev.rows.filter((r) => !test(r)) } : prev)),
    [],
  );
  return {
    rows: res?.rows ?? null,
    error: res?.round === round ? res.error : null,
    loading: !res || res.round !== round,
    at: res?.at ?? 0,
    reload,
    drop,
  };
}

/** Typing in a field, a modifier held, or a dialog open: the queue keys stay quiet. */
function ignored(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return true;
  const el = e.target as HTMLElement | null;
  if (el) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable)
      return true;
    // Enter on a focused button or link keeps its own meaning
    if (e.key === "Enter" && (tag === "BUTTON" || tag === "A")) return true;
  }
  return !!document.querySelector('[aria-modal="true"]');
}

/** The section's keys (listed in data.ts `SHORTCUTS`): one handler per action. */
export function useQueueKeys(part: Part, handlers: Partial<Record<KeyAction, () => void>>): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignored(e)) return;
      const s = shortcutFor(e.key, part);
      const run = s ? ref.current[s.action] : undefined;
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [part]);
}
