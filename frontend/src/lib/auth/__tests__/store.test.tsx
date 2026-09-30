// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { AuthContext, createAuthStore, useAuth, type AuthUser } from "../store";

const USER: AuthUser = {
  id: "u1",
  phone: "+216 ** *** *56",
  role: "user",
  status: "active",
  display_name: null,
  nickname: null,
  full_name: null,
  email: null,
  email_verified: false,
  account_type: null,
  has_password: false,
  language: "fr",
  verified_store: false,
  represented_carriers: [],
  unread_notifications: 3,
  preferences: { personalization: true },
};

describe("createAuthStore", () => {
  it("starts unknown, holds the token in memory only and notifies subscribers", () => {
    const store = createAuthStore({ channel: false });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    expect(store.getSnapshot()).toEqual({ status: "unknown", accessToken: null, user: null });
    expect(store.getServerSnapshot().status).toBe("unknown");

    store.setToken("t1");
    expect(store.getSnapshot()).toEqual({ status: "signed_in", accessToken: "t1", user: null });
    expect(store.getAccessToken()).toBe("t1");

    store.setUser(USER);
    expect(store.getSnapshot().user).toBe(USER);
    expect(store.getSnapshot().status).toBe("signed_in");

    store.markSignedOut();
    expect(store.getSnapshot()).toEqual({ status: "signed_out", accessToken: null, user: null });

    store.setSession({ accessToken: "t2", user: USER });
    expect(store.getSnapshot()).toEqual({ status: "signed_in", accessToken: "t2", user: USER });

    expect(listener).toHaveBeenCalledTimes(4);
    unsubscribe();
    store.reset();
    expect(listener).toHaveBeenCalledTimes(4);
    expect(store.getSnapshot().status).toBe("unknown");
    // Nothing is persisted.
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("snapshots are immutable and stable between changes", () => {
    const store = createAuthStore({ channel: false });
    const a = store.getSnapshot();
    expect(store.getSnapshot()).toBe(a);
    expect(Object.isFrozen(a)).toBe(true);
    store.setToken("t");
    expect(store.getSnapshot()).not.toBe(a);
  });
});

describe("useAuth", () => {
  it("re-renders on store changes through the context", () => {
    const store = createAuthStore({ channel: false });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthContext.Provider value={store}>{children}</AuthContext.Provider>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.status).toBe("unknown");
    expect(result.current.isRestoring).toBe(true);
    expect(result.current.isSignedIn).toBe(false);
    expect(result.current.store).toBe(store);

    act(() => {
      store.setSession({ accessToken: "t1", user: USER });
    });
    expect(result.current.isSignedIn).toBe(true);
    expect(result.current.accessToken).toBe("t1");
    expect(result.current.user?.unread_notifications).toBe(3);

    act(() => {
      store.markSignedOut();
    });
    expect(result.current.isSignedIn).toBe(false);
    expect(result.current.isRestoring).toBe(false);
    expect(result.current.user).toBeNull();
  });

  it("uses the app-wide store when no provider is mounted", () => {
    const { result } = renderHook(() => useAuth());
    expect(result.current.store.getSnapshot().status).toBe("unknown");
  });
});
