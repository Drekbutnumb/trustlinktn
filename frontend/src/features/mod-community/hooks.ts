"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { listCommunities } from "./api";
import type { Community } from "./data";

/** Is the key press meant for a field (or a modifier shortcut, or an open dialog)? */
function ignored(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return true;
  const el = e.target as HTMLElement | null;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return true;
  return !!document.querySelector('[role="dialog"],[role="alertdialog"]');
}

/**
 * One keyboard map for a part: `{ j: next, k: prev, Enter: open, d: dismiss... }` (letters in
 * lowercase, named keys as `KeyboardEvent.key`). Never while typing or while a dialog is open.
 */
export function useShortcuts(map: Record<string, (() => void) | undefined>, enabled = true): void {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (ignored(e)) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const run = map[key];
    if (!run) return;
    e.preventDefault();
    run();
  });
  useEffect(() => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enabled]);
}

/** Every community, archived ones too (`GET /communities`), read again when `round` changes. */
export function useCommunities(round: number) {
  const [data, setData] = useState<Community[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [own, setOwn] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    listCommunities(c.signal).then(
      (rows) => {
        setData(rows);
        setError(null);
      },
      (e) => {
        if (!c.signal.aborted) setError(e);
      },
    );
    return () => c.abort();
  }, [round, own]);
  return {
    data,
    error,
    reload: () => setOwn((n) => n + 1),
    /** Put one community's new state in the list (after archive / unarchive). */
    replace: (row: Community) =>
      setData((rows) => rows?.map((r) => (r.id === row.id ? row : r)) ?? rows),
  };
}

/** "Now", refreshed every minute: ages and their colours move while the page stays open. */
export function useNow(everyMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}
