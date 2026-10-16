// SYNCED FROM frontend/src/features/signin/hooks/useSecondsLeft.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useEffect, useState } from "react";

/** A wait the API asked for (`rate_limited` + `retryAfterSeconds`), in ms epoch. */
export interface Wait {
  /** When the wait ends. */
  until: number;
  /** When it was set (the countdown starts from there, not from a stale tick). */
  at: number;
}

export function waitFor(seconds: number, now: number = Date.now()): Wait {
  return { until: now + seconds * 1000, at: now };
}

/**
 * Whole seconds left of `wait` (0 when over or null), refreshed every second while a wait
 * runs and not at all otherwise. Pure render: the clock only moves in the interval.
 */
export function useSecondsLeft(wait: Wait | null): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [wait]);
  if (!wait) return 0;
  return Math.max(0, Math.ceil((wait.until - Math.max(now, wait.at)) / 1000));
}
