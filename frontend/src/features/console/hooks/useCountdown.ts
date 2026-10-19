"use client";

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

export const WAIT_MINUTES_ABOVE_S = 60;

export interface Wait {
  unit: "seconds" | "minutes";
  value: number;
}

export function waitOf(seconds: number): Wait {
  return seconds > WAIT_MINUTES_ABOVE_S
    ? { unit: "minutes", value: Math.ceil(seconds / 60) }
    : { unit: "seconds", value: seconds };
}

export function useCountdown(until: number | null): number {
  const getSnapshot = useCallback(() => secondsLeft(until, Date.now()), [until]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
