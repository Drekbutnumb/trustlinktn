"use client";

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
