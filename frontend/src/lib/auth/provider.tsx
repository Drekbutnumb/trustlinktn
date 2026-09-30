"use client";

/**
 * Mount once near the root (inside the locale layout). It exposes the store to
 * `useAuth()` and, on first mount in the browser, restores the session from the
 * refresh cookie (api map section 0 "App start": `refreshTokens`, `getMe`).
 *
 * The restore is skipped for a browser that holds no session marker (hint.ts): an
 * anonymous visitor has no refresh cookie, so `POST /auth/refresh` could only answer
 * 401 (a red console error on every page load). The store is marked signed out at
 * once instead. The provider keeps the marker in step with the store: set on
 * `signed_in` (sign-in, refresh, another tab), removed on `signed_out` (sign-out, a
 * refresh the backend refused).
 */
import { useEffect, type ReactNode } from "react";

import { restoreSession } from "@/lib/api/auth";

import { readSessionHint, writeSessionHint } from "./hint";
import { AuthContext, authStore, type AuthStore } from "./store";

export interface AuthProviderProps {
  children: ReactNode;
  /** A store other than the app-wide one (tests, stories). */
  store?: AuthStore;
  /**
   * Restore the session from the refresh cookie on mount and keep the session marker
   * (default: yes). `false` = the store is driven by hand; storage is not touched.
   */
  restore?: boolean;
}

export function AuthProvider({ children, store = authStore, restore = true }: AuthProviderProps) {
  useEffect(() => {
    if (!restore) return;

    const syncHint = () => {
      const { status } = store.getSnapshot();
      // "unknown" (backend unreachable, not answered yet) leaves the marker as it is.
      if (status === "signed_in") writeSessionHint(true);
      else if (status === "signed_out") writeSessionHint(false);
    };
    const unsubscribe = store.subscribe(syncHint);

    if (store.getSnapshot().status !== "unknown") {
      syncHint();
    } else if (readSessionHint() === "absent") {
      // No session was opened in this browser: nothing to restore, no request. Not a
      // sign-out, so the other tabs are not told.
      store.markSignedOut({ broadcast: false });
    } else {
      // Marker present, or storage unreadable (then only the cookie can tell).
      restoreSession({ store }).catch(() => {
        // Backend unreachable: the session stays "unknown" (not known to be gone, so no
        // sign-in redirect). Nothing is shown here: there is no app-wide health banner;
        // each screen reports it when the visitor acts (the scan console asks `/health`
        // and says "unreachable" or "services starting").
      });
    }

    return unsubscribe;
  }, [restore, store]);

  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}
