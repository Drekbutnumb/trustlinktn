import { useEffect, type ReactNode } from "react";

import { restoreSession } from "@/lib/api/auth";
import { storedRefreshToken } from "@/lib/api/refresh";

import { authStore, type AuthStore } from "./session";
import { AuthContext } from "./store";

export interface AuthProviderProps {
  children: ReactNode;
  store?: AuthStore;
}

/**
 * Restores the session at start: a refresh token kept on the phone -> a new access token and the
 * `/me` profile (the shared `restoreSession`); none -> signed out at once (a guest).
 */
export function AuthProvider({ children, store = authStore }: AuthProviderProps) {
  useEffect(() => {
    if (store.getSnapshot().status !== "unknown") return;
    if (!storedRefreshToken()) {
      store.markSignedOut({ broadcast: false });
      return;
    }
    restoreSession({ store }).catch(() => {
      // API unreachable: stay "unknown"; screens show their offline state and retry
    });
  }, [store]);

  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}
