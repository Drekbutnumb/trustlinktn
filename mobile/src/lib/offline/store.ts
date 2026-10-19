import { getItem, KEYS, removeItem, setItem } from "@/lib/storage";

import { platformBackend, type OfflineBackend } from "./backends";
import { fileNameOf, OFFLINE_LIMITS, OFFLINE_VERSION } from "./data";

export interface Saved<T> {
  value: T;
  at: number;
}

interface Envelope {
  v: number;
  owner: string;
  key: string;
  at: number;
  value: unknown;
}

let backend: OfflineBackend | null = null;

function files(): OfflineBackend {
  if (!backend) backend = platformBackend();
  return backend;
}

export function setOfflineBackend(next: OfflineBackend | null): void {
  backend = next;
}

export function offlineEnabled(): boolean {
  return getItem(KEYS.offlineOff) !== "1";
}

export function offlineOwner(): string | null {
  return getItem(KEYS.offlineOwner);
}

export function clearOffline(): void {
  try {
    files().clear();
  } catch {}
}

export function setOfflineEnabled(on: boolean): void {
  setItem(KEYS.offlineOff, on ? "0" : "1");
  if (!on) clearOffline();
}

export function setOfflineOwner(id: string | null): void {
  const before = offlineOwner();
  if (before !== id) clearOffline();
  if (id) setItem(KEYS.offlineOwner, id);
  else removeItem(KEYS.offlineOwner);
}

function parse(text: string | null): Envelope | null {
  if (!text) return null;
  try {
    const env = JSON.parse(text) as Envelope;
    return env && env.v === OFFLINE_VERSION && typeof env.at === "number" ? env : null;
  } catch {
    return null;
  }
}

function prune(prefix: string, keep: number): void {
  const store = files();
  const kept = store
    .names()
    .filter((n) => n.startsWith(prefix))
    .map((n) => ({ n, at: parse(store.read(n))?.at ?? 0 }))
    .sort((a, b) => b.at - a.at);
  for (const old of kept.slice(keep)) store.remove(old.n);
}

export function saveOffline(key: string, value: unknown, now: number = Date.now()): boolean {
  const owner = offlineOwner();
  if (!owner || !offlineEnabled()) return false;
  try {
    const env: Envelope = { v: OFFLINE_VERSION, owner, key, at: now, value };
    files().write(fileNameOf(key), JSON.stringify(env));
    const limit = OFFLINE_LIMITS.find((l) => key.startsWith(l.prefix));
    if (limit) prune(limit.prefix, limit.keep);
    return true;
  } catch {
    return false;
  }
}

export function readOffline<T>(key: string): Saved<T> | null {
  const owner = offlineOwner();
  if (!owner || !offlineEnabled()) return null;
  try {
    const env = parse(files().read(fileNameOf(key)));
    if (!env) return null;
    if (env.owner !== owner) {
      clearOffline();
      return null;
    }
    return env.key === key ? { value: env.value as T, at: env.at } : null;
  } catch {
    return null;
  }
}

export function forgetOffline(key: string): void {
  try {
    files().remove(fileNameOf(key));
  } catch {}
}
