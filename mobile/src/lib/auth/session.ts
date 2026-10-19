import type { components } from "@/lib/api/schema";

export type AuthUser = components["schemas"]["MeOut"];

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
  setToken(accessToken: string): void;
  setUser(user: AuthUser | null): void;
  setSession(session: { accessToken: string; user: AuthUser | null }): void;
  markSignedOut(options?: { broadcast?: boolean }): void;
  reset(): void;
}

const INITIAL: AuthSnapshot = Object.freeze({ status: "unknown", accessToken: null, user: null });

const CHANNEL_NAME = "tl-auth";

type ChannelMessage =
  | { type: "session"; accessToken: string; user: AuthUser | null }
  | { type: "user"; user: AuthUser | null }
  | { type: "signed_out" };

export interface CreateAuthStoreOptions {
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

export const authStore: AuthStore = createAuthStore();
