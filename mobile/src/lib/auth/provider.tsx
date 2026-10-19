import { useEffect, type ReactNode } from "react";
import { AppState } from "react-native";

import { restoreSession } from "@/lib/api/auth";
import { storedRefreshToken } from "@/lib/api/refresh";
import { bindOfflineToAuth, isOfflineError, noteStartedOffline } from "@/lib/offline";

import { authStore, type AuthStore } from "./session";
import { AuthContext } from "./store";

export interface AuthProviderProps {
  children: ReactNode;
  store?: AuthStore;
}

function restore(store: AuthStore): void {
  restoreSession({ store }).then(
    () => noteStartedOffline(false),
    (error: unknown) => noteStartedOffline(isOfflineError(error)),
  );
}

export function AuthProvider({ children, store = authStore }: AuthProviderProps) {
  useEffect(() => bindOfflineToAuth(store), [store]);

  useEffect(() => {
    if (store.getSnapshot().status !== "unknown") return;
    if (!storedRefreshToken()) {
      store.markSignedOut({ broadcast: false });
      return;
    }
    restore(store);
  }, [store]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active" || store.getSnapshot().status !== "unknown") return;
      if (storedRefreshToken()) restore(store);
    });
    return () => subscription.remove();
  }, [store]);

  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}
