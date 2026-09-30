"use client";

/**
 * Seconds left until `until` (a timestamp), refreshed 4 times a second; `0`
 * when there is nothing to wait for. Used by the rate-limit error state
 * ("réessayez dans N s", or "N min" for a long wait: `waitOf`) to enable the
 * retry button when the wait is over.
 */
import { useCallback, useSyncExternalStore } from "react";

function subscribe(onTick: () => void): () => void {
  const id = setInterval(onTick, 250);
  return () => clearInterval(id);
}

const getServerSnapshot = () => 0;

export function secondsLeft(until: number | null, now: number): number {
  if (until === null) return 0;
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** Above this many seconds a wait is said in minutes. */
export const WAIT_MINUTES_ABOVE_S = 60;

export interface Wait {
  unit: "seconds" | "minutes";
  value: number;
}

/**
 * How to say a wait. The rate-limit window is one hour, so `retry_after_seconds`
 * can be "3412": seconds up to a minute, then whole minutes rounded up (the text
 * never promises less than the real wait).
 */
export function waitOf(seconds: number): Wait {
  return seconds > WAIT_MINUTES_ABOVE_S
    ? { unit: "minutes", value: Math.ceil(seconds / 60) }
    : { unit: "seconds", value: seconds };
}

export function useCountdown(until: number | null): number {
  const getSnapshot = useCallback(() => secondsLeft(until, Date.now()), [until]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
