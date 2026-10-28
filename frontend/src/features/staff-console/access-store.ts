"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { getStaffAccess } from "@/lib/api";

import type { StaffAccess } from "./console-data";

let current: StaffAccess | null = null;
let loading = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function setStaffAccess(next: StaffAccess | null) {
  current = next;
  emit();
}

export async function reloadStaffAccess(): Promise<void> {
  if (loading) return;
  loading = true;
  try {
    current = await getStaffAccess();
    emit();
  } catch {
  } finally {
    loading = false;
  }
}

export function useStaffAccess(enabled: boolean): { access: StaffAccess | null; reload: () => void } {
  const access = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
  useEffect(() => {
    if (enabled && !current) void reloadStaffAccess();
  }, [enabled]);
  const reload = useCallback(() => void reloadStaffAccess(), []);
  return { access, reload };
}
