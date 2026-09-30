"use client";

import { useCallback, useState } from "react";

import { logout } from "../api";

/**
 * "Se déconnecter": calls `POST /auth/logout` and clears the session. The auth store
 * becomes `signed_out` either way (the helper clears it in a `finally`), so the header
 * re-renders with the visitor links by itself; `onDone` runs afterwards (close a menu).
 */
export function useSignOut(onDone?: () => void) {
  const [busy, setBusy] = useState(false);

  const signOut = useCallback(async () => {
    setBusy(true);
    try {
      await logout();
    } catch {
      // The local session is already gone; a server-side failure changes nothing for the user.
    } finally {
      setBusy(false);
      onDone?.();
    }
  }, [onDone]);

  return { signOut, busy };
}
