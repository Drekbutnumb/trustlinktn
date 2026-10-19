"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { toApiError, type ApiError } from "@/lib/api";

import { shortcutFor, type KeyAction, type Part } from "./data";

export interface Queue<T> {
  rows: T[] | null;
  error: ApiError | null;
  loading: boolean;
  at: number;
  reload: () => void;
  drop: (test: (row: T) => boolean) => void;
}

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

function ignored(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return true;
  const el = e.target as HTMLElement | null;
  if (el) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable)
      return true;
    if (e.key === "Enter" && (tag === "BUTTON" || tag === "A")) return true;
  }
  return !!document.querySelector('[aria-modal="true"]');
}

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
