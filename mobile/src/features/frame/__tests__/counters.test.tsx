/**
 * The website's `useCounters` on a phone (src/lib/api/hooks.ts, synced): React Native's `window` is
 * the bare global object, without `addEventListener`, so the hook must not touch window events;
 * the counters are read again when the app comes back to the front (AppState "active").
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { AppState } from "react-native";

import { getCounters, type Counters } from "@/lib/api/frame";
import { useCounters } from "@/lib/api/hooks";
import { AuthContext } from "@/lib/auth/store";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";

jest.mock("@/lib/api/frame", () => ({ getCounters: jest.fn() }));

const counters = (n: number) => ({ notifications_unread: n }) as unknown as Counters;
const loadCounters = getCounters as jest.MockedFunction<typeof getCounters>;
const addListener = AppState.addEventListener as unknown as jest.Mock;

type WindowEvents = { addEventListener?: unknown; removeEventListener?: unknown };
const win = window as unknown as WindowEvents;
let saved: WindowEvents;

beforeEach(() => {
  saved = { addEventListener: win.addEventListener, removeEventListener: win.removeEventListener };
  // a real phone: no window events at all
  win.addEventListener = undefined;
  win.removeEventListener = undefined;
  loadCounters.mockReset();
  addListener.mockClear();
});

afterEach(() => {
  win.addEventListener = saved.addEventListener;
  win.removeEventListener = saved.removeEventListener;
});

function signedIn() {
  const store = createAuthStore({ channel: false });
  store.setSession({ accessToken: "t", user: { id: "u1" } as AuthUser });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(AuthContext.Provider, { value: store }, children);
  return { store, wrapper };
}

describe("useCounters on a phone", () => {
  it("loads signed in without window.addEventListener, and again when the app is back in front", async () => {
    loadCounters.mockResolvedValueOnce(counters(1)).mockResolvedValueOnce(counters(4));
    const { wrapper } = signedIn();
    const { result, unmount } = await renderHook(() => useCounters(), { wrapper });

    await waitFor(() => expect(result.current.counters).toEqual(counters(1)));
    expect(loadCounters).toHaveBeenCalledTimes(1);

    // the app's own AppState listener (not window "focus")
    const call = addListener.mock.calls.find(([event]) => event === "change");
    expect(call).toBeDefined();
    const onChange = call![1] as (state: string) => void;

    await act(async () => onChange("background"));
    expect(loadCounters).toHaveBeenCalledTimes(1);

    await act(async () => onChange("active"));
    await waitFor(() => expect(result.current.counters).toEqual(counters(4)));
    expect(loadCounters).toHaveBeenCalledTimes(2);

    await unmount();
  });

  it("stays quiet for a guest", async () => {
    const store = createAuthStore({ channel: false });
    store.markSignedOut({ broadcast: false });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(AuthContext.Provider, { value: store }, children);
    const { result, unmount } = await renderHook(() => useCounters(), { wrapper });
    expect(result.current.counters).toBeNull();
    expect(loadCounters).not.toHaveBeenCalled();
    expect(addListener.mock.calls.some(([event]) => event === "change")).toBe(false);
    await unmount();
  });
});
