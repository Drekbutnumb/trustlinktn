"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { restoreSession } from "@/lib/api/auth";

import { readSessionHint, writeSessionHint } from "./hint";
import { AuthContext, authStore, type AuthStore } from "./store";

export interface AuthProviderProps {
  children: ReactNode;
  store?: AuthStore;
  restore?: boolean;
}

export interface SessionRestore {
  readonly failure: unknown;
  retry(): void;
}

const RestoreContext = createContext<SessionRestore>({ failure: null, retry: () => {} });

export function useSessionRestore(): SessionRestore {
  return useContext(RestoreContext);
}

export function AuthProvider({ children, store = authStore, restore = true }: AuthProviderProps) {
  const [failure, setFailure] = useState<unknown>(null);

  const attempt = useCallback(() => {
    restoreSession({ store }).then(
      () => setFailure(null),
      (error: unknown) => setFailure(store.getSnapshot().status === "unknown" ? error : null),
    );
  }, [store]);

  useEffect(() => {
    if (!restore) return;

    const syncHint = () => {
      const { status } = store.getSnapshot();
      if (status === "signed_in") writeSessionHint(true);
      else if (status === "signed_out") writeSessionHint(false);
    };
    const unsubscribe = store.subscribe(syncHint);

    if (store.getSnapshot().status !== "unknown") {
      syncHint();
    } else if (readSessionHint() === "absent") {
      store.markSignedOut({ broadcast: false });
    } else {
      attempt();
    }

    return unsubscribe;
  }, [restore, store, attempt]);

  const value = useMemo<SessionRestore>(
    () => ({
      failure,
      retry: () => {
        setFailure(null);
        attempt();
      },
    }),
    [failure, attempt],
  );

  return (
    <AuthContext.Provider value={store}>
      <RestoreContext.Provider value={value}>{children}</RestoreContext.Provider>
    </AuthContext.Provider>
  );
}
