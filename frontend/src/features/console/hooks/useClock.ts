"use client";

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
