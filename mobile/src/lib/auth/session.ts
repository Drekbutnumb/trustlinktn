// SYNCED FROM frontend/src/lib/auth/session.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Tiny auth store: the access token and the signed-in user, in memory only.
 *
 * - The access token is never persisted (api map 2.1: "keep the token in memory,
 *   never localStorage"). The only thing that survives a reload is the httpOnly
 *   `tl_refresh` cookie set by the backend; `restoreSession()` (src/lib/api/auth.ts)
 *   turns it back into a token at app start. (`AuthProvider` also keeps a non-secret
 *   "this browser holds a session" flag, hint.ts, to skip that call for visitors.)
 * - Zustand-free: a plain external store (this file, no React) read through the
 *   context + `useSyncExternalStore` hooks in store.ts. Safe to import from server
 *   code (the API client does).
 * - Tabs share the session through a BroadcastChannel (api map 2.1 "share the
 *   result across tabs"): a refresh or a sign-out in one tab reaches the others.
 */
import type { components } from "@/lib/api/schema";

/** `GET /me` (api map 2.1): masked phone, role, status, menus flags. */
export type AuthUser = components["schemas"]["MeOut"];

/**
 * - `unknown`: app just started, the refresh cookie may still restore a session.
 * - `signed_out`: no session (a refresh failed or the user signed out).
 * - `signed_in`: we hold an access token.
 */
export type AuthStatus = "unknown" | "signed_out" | "signed_in";

export interface AuthSnapshot {
  readonly status: AuthStatus;
  readonly accessToken: string | null;
  readonly user: AuthUser | null;
}

export interface AuthStore {
  getSnapshot(): AuthSnapshot;
  getServerSnapshot(): AuthSnapshot;
  subscribe(listener: () => void): () => void;
  getAccessToken(): string | null;
  /** A new access token (sign-in or refresh): status becomes `signed_in`. */
  setToken(accessToken: string): void;
  /** The `/me` profile (or null to drop it, keeping the token). */
  setUser(user: AuthUser | null): void;
  setSession(session: { accessToken: string; user: AuthUser | null }): void;
  /**
   * Sign-out or a refresh that failed: token and user gone, status `signed_out`. The other
   * tabs follow, except with `broadcast: false`: this tab only learned that it has no
   * session to restore (app start without the session marker), nothing was closed.
   */
  markSignedOut(options?: { broadcast?: boolean }): void;
  /** Back to the boot state (tests). */
  reset(): void;
}

const INITIAL: AuthSnapshot = Object.freeze({ status: "unknown", accessToken: null, user: null });

const CHANNEL_NAME = "tl-auth";

type ChannelMessage =
  | { type: "session"; accessToken: string; user: AuthUser | null }
  | { type: "user"; user: AuthUser | null }
  | { type: "signed_out" };

export interface CreateAuthStoreOptions {
  /** Share the session with the other tabs of this origin (default: yes, in a browser). */
  channel?: boolean;
}

export function createAuthStore(options: CreateAuthStoreOptions = {}): AuthStore {
  let snapshot: AuthSnapshot = INITIAL;
  const listeners = new Set<() => void>();
  let channel: BroadcastChannel | null = null;
  const wantChannel =
    (options.channel ?? true) &&
    typeof window !== "undefined" &&
    typeof BroadcastChannel !== "undefined";

  function emit() {
    for (const l of listeners) l();
  }

  function apply(next: AuthSnapshot, broadcast: ChannelMessage | null) {
    snapshot = Object.freeze(next);
    emit();
    if (broadcast && channel) channel.postMessage(broadcast);
  }

  function onMessage(event: MessageEvent<ChannelMessage>) {
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "session") {
      apply({ status: "signed_in", accessToken: msg.accessToken, user: msg.user }, null);
    } else if (msg.type === "user") {
      apply({ ...snapshot, user: msg.user }, null);
    } else if (msg.type === "signed_out") {
      apply({ status: "signed_out", accessToken: null, user: null }, null);
    }
  }

  // The channel opens on the first subscriber (a mounted React tree), so importing
  // the store on the server or in a unit test never opens one.
  function ensureChannel() {
    if (channel || !wantChannel) return;
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.addEventListener("message", onMessage);
    } catch {
      channel = null;
    }
  }

  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => INITIAL,
    subscribe(listener) {
      ensureChannel();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getAccessToken: () => snapshot.accessToken,
    setToken(accessToken) {
      apply(
        { status: "signed_in", accessToken, user: snapshot.user },
        { type: "session", accessToken, user: snapshot.user },
      );
    },
    setUser(user) {
      apply({ ...snapshot, user }, { type: "user", user });
    },
    setSession({ accessToken, user }) {
      apply({ status: "signed_in", accessToken, user }, { type: "session", accessToken, user });
    },
    markSignedOut(options) {
      apply(
        { status: "signed_out", accessToken: null, user: null },
        options?.broadcast === false ? null : { type: "signed_out" },
      );
    },
    reset() {
      apply(INITIAL, null);
    },
  };
}

/** The app-wide store (one per browser tab). Components read it through `useAuth()`. */
export const authStore: AuthStore = createAuthStore();
