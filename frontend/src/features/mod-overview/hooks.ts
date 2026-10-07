"use client";

import { useEffect, useRef, useState } from "react";

import { type ApiError, toApiError } from "@/lib/api";

import { LOADERS } from "./api";
import { QUEUES, type QueueId, type QueueSummary, shortcutOf, type ShortcutAction } from "./data";

/** One answer of the API: still loading, ready, or the error envelope. */
export type Slot<T> =
  { state: "loading" } | { state: "ready"; data: T } | { state: "error"; error: ApiError };

const LOADING = { state: "loading" } as const;

/**
 * One call, again when `arg` or `round` changes (and only once `enabled`). A new `round` keeps the
 * last answer on screen until the new one lands (a refresh never blanks the page); a new `arg`
 * shows "loading".
 */
export function useResource<A extends string | number | boolean, T>(
  load: (arg: A, signal: AbortSignal) => Promise<T>,
  arg: A,
  round: number,
  enabled = true,
): Slot<T> {
  const [box, setBox] = useState<{ arg: A; slot: Slot<T> } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    load(arg, c.signal).then(
      (data) => {
        if (!c.signal.aborted) setBox({ arg, slot: { state: "ready", data } });
      },
      (e: unknown) => {
        if (!c.signal.aborted) setBox({ arg, slot: { state: "error", error: toApiError(e) } });
      },
    );
    return () => c.abort();
  }, [load, arg, round, enabled]);
  return box && box.arg === arg ? box.slot : LOADING;
}

export type QueueSlots = Partial<Record<QueueId, Slot<QueueSummary>>>;

/** Every queue of `QUEUES`, each landing as soon as its own call answers. */
export function useQueues(round: number, enabled: boolean): QueueSlots {
  const [slots, setSlots] = useState<QueueSlots>({});
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    for (const q of QUEUES) {
      LOADERS[q.id](c.signal).then(
        (data) => {
          if (!c.signal.aborted) setSlots((s) => ({ ...s, [q.id]: { state: "ready", data } }));
        },
        (e: unknown) => {
          if (!c.signal.aborted)
            setSlots((s) => ({ ...s, [q.id]: { state: "error", error: toApiError(e) } }));
        },
      );
    }
    return () => c.abort();
  }, [round, enabled]);
  return slots;
}

/** The summaries that answered (the others are loading or failed). */
export function readySummaries(slots: QueueSlots): Partial<Record<QueueId, QueueSummary>> {
  const out: Partial<Record<QueueId, QueueSummary>> = {};
  for (const [id, slot] of Object.entries(slots) as [QueueId, Slot<QueueSummary>][]) {
    if (slot.state === "ready") out[id] = slot.data;
  }
  return out;
}

/** The time, again every `ms` (ages move while the page stays open). */
export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

/** True when typing in a field: the page's keys stay out of the way. */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return (
    el.isContentEditable ||
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT"
  );
}

/**
 * The page's keys (`SHORTCUTS` in data.ts): the latest handler runs; nothing while typing, while a
 * dialog is open, or for Enter on a link or a button (it already does its own thing).
 */
export function useShortcuts(handle: (action: ShortcutAction, e: KeyboardEvent) => void): void {
  const ref = useRef(handle);
  useEffect(() => {
    ref.current = handle;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing(e.target)) return;
      if (e.key === "Enter" && (e.target as HTMLElement | null)?.closest?.("a,button")) return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      const action = shortcutOf(e);
      if (action) ref.current(action, e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
