import { useEffect, type ReactNode } from "react";

import { restoreSession } from "@/lib/api/auth";
import { storedRefreshToken } from "@/lib/api/refresh";

import { authStore, type AuthStore } from "./session";
import { AuthContext } from "./store";

export interface AuthProviderProps {
  children: ReactNode;
  store?: AuthStore;
}

export function AuthProvider({ children, store = authStore }: AuthProviderProps) {
  useEffect(() => {
    if (store.getSnapshot().status !== "unknown") return;
    if (!storedRefreshToken()) {
      store.markSignedOut({ broadcast: false });
      return;
    }
    restoreSession({ store }).catch(() => {});
  }, [store]);

  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}
