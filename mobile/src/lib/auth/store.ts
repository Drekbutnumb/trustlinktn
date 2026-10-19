"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

import { authStore, type AuthSnapshot, type AuthStore } from "./session";

export { authStore, createAuthStore } from "./session";
export type {
  AuthSnapshot,
  AuthStatus,
  AuthStore,
  AuthUser,
  CreateAuthStoreOptions,
} from "./session";

export const AuthContext = createContext<AuthStore>(authStore);

export function useAuthStore(): AuthStore {
  return useContext(AuthContext);
}

export interface UseAuthResult extends AuthSnapshot {
  readonly isSignedIn: boolean;
  readonly isRestoring: boolean;
  readonly store: AuthStore;
}

export function useAuth(): UseAuthResult {
  const store = useAuthStore();
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  return {
    ...snapshot,
    isSignedIn: snapshot.status === "signed_in",
    isRestoring: snapshot.status === "unknown",
    store,
  };
}
