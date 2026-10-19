"use client";

import { useCallback, useState } from "react";

import { logout } from "../api";

export function useSignOut(onDone?: () => void) {
  const [busy, setBusy] = useState(false);

  const signOut = useCallback(async () => {
    setBusy(true);
    try {
      await logout();
    } catch {
    } finally {
      setBusy(false);
      onDone?.();
    }
  }, [onDone]);

  return { signOut, busy };
}
