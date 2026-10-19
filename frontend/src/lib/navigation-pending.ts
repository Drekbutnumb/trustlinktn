import { useSyncExternalStore } from "react";

export const ORPHAN_TIMEOUT_MS = 8000;

const pendingLinks = new Set<string>();
const orphans = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function forget(id: string): boolean {
  const timer = orphans.get(id);
  if (timer !== undefined) clearTimeout(timer);
  orphans.delete(id);
  return pendingLinks.delete(id);
}

export function reportLinkPending(id: string, pending: boolean): void {
  if (pending) {
    if (pendingLinks.has(id)) return;
    pendingLinks.add(id);
    emit();
  } else if (forget(id)) {
    emit();
  }
}

export function orphanLinkPending(id: string): void {
  if (!pendingLinks.has(id) || orphans.has(id)) return;
  orphans.set(
    id,
    setTimeout(() => reportLinkPending(id, false), ORPHAN_TIMEOUT_MS),
  );
}

export function settleOrphanedLinks(): void {
  let changed = false;
  for (const id of Array.from(orphans.keys())) changed = forget(id) || changed;
  if (changed) emit();
}

export function isNavigationPending(): boolean {
  return pendingLinks.size > 0;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverSnapshot = () => false;

export function useNavigationPending(): boolean {
  return useSyncExternalStore(subscribe, isNavigationPending, serverSnapshot);
}
