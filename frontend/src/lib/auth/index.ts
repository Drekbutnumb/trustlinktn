/**
 * Public surface of the auth session.
 *
 * - Server-safe (plain modules): the store itself (`authStore`, `createAuthStore`, the types)
 *   from ./session, `getDeviceKey` from ./device and the session marker from ./hint.
 * - Client only ("use client" boundaries): `AuthProvider` (./provider) and the React hooks
 *   `useAuth` / `useAuthStore` / `AuthContext` (./store). A server component may import and
 *   render `AuthProvider` from here (the root layout does); it must not call the hooks.
 */
export {
  authStore,
  createAuthStore,
  type AuthSnapshot,
  type AuthStatus,
  type AuthStore,
  type AuthUser,
  type CreateAuthStoreOptions,
} from "./session";
export { AuthContext, useAuth, useAuthStore, type UseAuthResult } from "./store";
export { AuthProvider, type AuthProviderProps } from "./provider";
export { getDeviceKey } from "./device";
export { SESSION_HINT_KEY, readSessionHint, writeSessionHint, type SessionHint } from "./hint";
