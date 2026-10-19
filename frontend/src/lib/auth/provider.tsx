"use client";

import { useEffect, type ReactNode } from "react";

import { restoreSession } from "@/lib/api/auth";

import { readSessionHint, writeSessionHint } from "./hint";
import { AuthContext, authStore, type AuthStore } from "./store";

export interface AuthProviderProps {
  children: ReactNode;
  store?: AuthStore;
  restore?: boolean;
}

export function AuthProvider({ children, store = authStore, restore = true }: AuthProviderProps) {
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
      restoreSession({ store }).catch(() => {});
    }

    return unsubscribe;
  }, [restore, store]);

  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}
