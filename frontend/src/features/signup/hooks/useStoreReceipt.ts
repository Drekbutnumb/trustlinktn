"use client";

import { useEffect, useSyncExternalStore } from "react";

import { getStoreReceipt, type StoreReceipt } from "../api";

export const RECEIPT_TRIES = 6;
export const RECEIPT_WAIT_MS = 2_000;

const receipts = new Map<string, StoreReceipt | null>();
const loading = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load(id: string) {
  loading.add(id);
  try {
    for (let i = 0; i < RECEIPT_TRIES; i += 1) {
      const receipt = await getStoreReceipt(id).catch(() => null);
      if (receipt) {
        receipts.set(id, receipt);
        emit();
        if (receipt.picture_url) return;
      }
      await new Promise((resolve) => setTimeout(resolve, RECEIPT_WAIT_MS));
    }
  } finally {
    loading.delete(id);
  }
}

export function forgetStoreReceipts() {
  receipts.clear();
  emit();
}

export function useStoreReceipt(id: string | null, enabled: boolean): StoreReceipt | null {
  const receipt = useSyncExternalStore(
    subscribe,
    () => (id ? (receipts.get(id) ?? null) : null),
    () => null,
  );
  useEffect(() => {
    if (!enabled || !id || loading.has(id)) return;
    const known = receipts.get(id);
    if (known?.picture_url) return;
    void load(id);
  }, [enabled, id]);
  return receipt;
}
