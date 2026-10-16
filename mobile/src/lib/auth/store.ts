// SYNCED FROM frontend/src/lib/auth/store.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

/**
 * React side of the auth store: the context that hands the store to components
 * and `useAuth()` (useSyncExternalStore). The store itself lives in session.ts so
 * server code (the API client, RSC) can import it without touching React context.
 *
 * This module is a client boundary ("use client"): React context does not exist
 * in server components, and the root layout imports `AuthProvider` through
 * `@/lib/auth`. Server code never needs anything from here; it imports
 * `@/lib/auth/session` directly.
 */
import { createContext, useContext, useSyncExternalStore } from "react";

import { authStore, type AuthSnapshot, type AuthStore } from "./session";

// Explicit re-exports (not `export *`): a client boundary needs statically known export names.
export { authStore, createAuthStore } from "./session";
export type {
  AuthSnapshot,
  AuthStatus,
  AuthStore,
  AuthUser,
  CreateAuthStoreOptions,
} from "./session";

/** Lets tests (or a storybook) inject a fresh store; defaults to the app-wide one. */
export const AuthContext = createContext<AuthStore>(authStore);

export function useAuthStore(): AuthStore {
  return useContext(AuthContext);
}

export interface UseAuthResult extends AuthSnapshot {
  readonly isSignedIn: boolean;
  /** Still unknown: the session restore has not answered yet. */
  readonly isRestoring: boolean;
  readonly store: AuthStore;
}

/** Current session, re-rendering on every change (tearing-safe via useSyncExternalStore). */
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
