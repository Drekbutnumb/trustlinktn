"use client";

/**
 * `origin + pathname` of the current page, for the permalink line of the
 * report. `null` on the server and during hydration (the report only renders
 * after a scan, so the real value is always there when it matters).
 */
import { useSyncExternalStore } from "react";

function subscribe(): () => void {
  return () => {};
}

function getSnapshot(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

function getServerSnapshot(): string | null {
  return null;
}

export function useLocationBase(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
