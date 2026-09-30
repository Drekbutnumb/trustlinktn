"use client";

/**
 * The console's live clock (`hh:mm:ss`, local time), ticking every second.
 * Hydration-safe: the server and the first client render return `null` (the
 * header shows a placeholder), then the real time appears.
 */
import { useSyncExternalStore } from "react";

import { formatClock } from "../view";

function subscribe(onTick: () => void): () => void {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}

function getSnapshot(): string {
  return formatClock(new Date());
}

function getServerSnapshot(): string | null {
  return null;
}

export function useClock(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
