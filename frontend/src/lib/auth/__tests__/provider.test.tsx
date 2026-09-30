// @vitest-environment jsdom
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SESSION_HINT_KEY, readSessionHint, writeSessionHint } from "../hint";
import { AuthProvider } from "../provider";
import { createAuthStore, type AuthStore } from "../session";

// The only caller of `POST /auth/refresh` at app start is `restoreSession()`: the provider
// not calling it is the provider not sending the request.
const { restoreSession } = vi.hoisted(() => ({
  restoreSession: vi.fn<(options: { store: AuthStore }) => Promise<unknown>>(),
}));

vi.mock("@/lib/api/auth", () => ({ restoreSession }));

const fetchSpy = vi.fn();

function mount(store: AuthStore, props: { restore?: boolean } = {}) {
  return render(
    <AuthProvider store={store} {...props}>
      <p>app</p>
    </AuthProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  restoreSession.mockReset();
  restoreSession.mockResolvedValue(null);
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("session marker (hint.ts)", () => {
  it("is absent by default, present once written, absent again once removed", () => {
    expect(readSessionHint()).toBe("absent");
    writeSessionHint(true);
    expect(readSessionHint()).toBe("present");
    // Not a credential: a constant flag, nothing about the account.
    expect(window.localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
    writeSessionHint(false);
    expect(readSessionHint()).toBe("absent");
    expect(window.localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
  });

  it("answers unavailable when storage cannot be read, and never throws on write", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readSessionHint()).toBe("unavailable");
    expect(() => writeSessionHint(true)).not.toThrow();
  });
});

describe("AuthProvider: app start", () => {
  it("anonymous visitor (no marker): no refresh request, signed out at once", () => {
    const store = createAuthStore({ channel: false });
    mount(store);

    expect(restoreSession).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(store.getSnapshot()).toEqual({ status: "signed_out", accessToken: null, user: null });
    expect(readSessionHint()).toBe("absent");
  });

  it("marker present: restores the session once and keeps the marker", async () => {
    writeSessionHint(true);
    const store = createAuthStore({ channel: false });
    restoreSession.mockImplementation(async ({ store: target }) => {
      target.setToken("fresh");
      return null;
    });
    mount(store);

    expect(restoreSession).toHaveBeenCalledTimes(1);
    expect(restoreSession).toHaveBeenCalledWith({ store });
    await waitFor(() => expect(store.getSnapshot().status).toBe("signed_in"));
    expect(readSessionHint()).toBe("present");
  });

  it("marker present but the backend refuses the cookie: signed out, marker removed", async () => {
    writeSessionHint(true);
    const store = createAuthStore({ channel: false });
    restoreSession.mockImplementation(async ({ store: target }) => {
      target.markSignedOut();
      return null;
    });
    mount(store);

    await waitFor(() => expect(store.getSnapshot().status).toBe("signed_out"));
    expect(readSessionHint()).toBe("absent");

    // The next page load is an anonymous one: no request.
    restoreSession.mockClear();
    mount(createAuthStore({ channel: false }));
    expect(restoreSession).not.toHaveBeenCalled();
  });

  it("marker present and the backend unreachable: still unknown, marker kept", async () => {
    writeSessionHint(true);
    const store = createAuthStore({ channel: false });
    restoreSession.mockRejectedValue(new Error("network_error"));
    mount(store);

    await waitFor(() => expect(restoreSession).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(store.getSnapshot().status).toBe("unknown");
    expect(readSessionHint()).toBe("present");
  });

  it("storage unreadable: only the cookie can tell, so the refresh is tried", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const store = createAuthStore({ channel: false });
    mount(store);

    expect(restoreSession).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().status).toBe("unknown");
  });

  it("a store that already knows its state is not restored; the marker follows it", () => {
    const store = createAuthStore({ channel: false });
    store.setToken("t");
    mount(store);

    expect(restoreSession).not.toHaveBeenCalled();
    expect(readSessionHint()).toBe("present");
  });
});

describe("AuthProvider: the marker follows the session", () => {
  it("is set at sign-in and removed at sign-out", () => {
    const store = createAuthStore({ channel: false });
    mount(store);
    expect(readSessionHint()).toBe("absent");

    act(() => store.setToken("t"));
    expect(readSessionHint()).toBe("present");

    act(() => store.markSignedOut());
    expect(readSessionHint()).toBe("absent");
  });

  it("stops following once unmounted", () => {
    const store = createAuthStore({ channel: false });
    const view = mount(store);
    view.unmount();

    store.setToken("t");
    expect(readSessionHint()).toBe("absent");
  });

  it("restore={false}: no request, no storage, the store is left alone", () => {
    writeSessionHint(true);
    const store = createAuthStore({ channel: false });
    mount(store, { restore: false });

    expect(restoreSession).not.toHaveBeenCalled();
    expect(store.getSnapshot().status).toBe("unknown");

    act(() => store.markSignedOut());
    expect(readSessionHint()).toBe("present");
  });
});

describe("markSignedOut({ broadcast: false })", () => {
  it("does not tell the other tabs (no session to restore is not a sign-out)", () => {
    const postMessage = vi.fn();
    class ChannelStub {
      postMessage = postMessage;
      addEventListener() {}
    }
    vi.stubGlobal("BroadcastChannel", ChannelStub);
    const store = createAuthStore();
    const unsubscribe = store.subscribe(() => {}); // opens the channel

    store.markSignedOut({ broadcast: false });
    expect(store.getSnapshot().status).toBe("signed_out");
    expect(postMessage).not.toHaveBeenCalled();

    store.markSignedOut();
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "signed_out" });
    unsubscribe();
  });

  it("the anonymous app start is silent for the other tabs", () => {
    const postMessage = vi.fn();
    class ChannelStub {
      postMessage = postMessage;
      addEventListener() {}
    }
    vi.stubGlobal("BroadcastChannel", ChannelStub);
    const store = createAuthStore();
    mount(store);

    expect(store.getSnapshot().status).toBe("signed_out");
    expect(postMessage).not.toHaveBeenCalled();
  });
});
