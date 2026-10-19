import { useSyncExternalStore } from "react";

import { ApiErrorCode, isApiError } from "@/lib/api/errors";
import type { AuthStore } from "@/lib/auth/session";

import { clearOffline, readOffline, saveOffline, setOfflineOwner } from "./store";

export function isOfflineError(error: unknown): boolean {
  if (isApiError(error)) return error.status === 0 && error.code === ApiErrorCode.networkError;
  return error instanceof TypeError;
}

export interface Loaded<T> {
  value: T;
  offlineAt: number | null;
}

export async function withOffline<T>(
  key: string,
  load: () => Promise<T>,
  keep: (value: T) => unknown = (value) => value,
): Promise<Loaded<T>> {
  try {
    const value = await load();
    const kept = keep(value);
    if (kept !== undefined) saveOffline(key, kept);
    return { value, offlineAt: null };
  } catch (error) {
    if (isOfflineError(error)) {
      const saved = readOffline<T>(key);
      if (saved) return { value: saved.value, offlineAt: saved.at };
    }
    throw error;
  }
}

let startedOffline = false;
const listeners = new Set<() => void>();

export function noteStartedOffline(on: boolean): void {
  if (startedOffline === on) return;
  startedOffline = on;
  listeners.forEach((l) => l());
}

export function startedOfflineNow(): boolean {
  return startedOffline;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useStartedOffline(): boolean {
  return useSyncExternalStore(subscribe, startedOfflineNow, startedOfflineNow);
}

export function bindOfflineToAuth(store: AuthStore): () => void {
  const sync = () => {
    const snap = store.getSnapshot();
    if (snap.status === "signed_out") {
      setOfflineOwner(null);
      clearOffline();
      return;
    }
    if (snap.status === "signed_in") {
      noteStartedOffline(false);
      if (snap.user?.id) setOfflineOwner(snap.user.id);
    }
  };
  sync();
  return store.subscribe(sync);
}
