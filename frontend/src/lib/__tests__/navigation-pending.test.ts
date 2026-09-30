/**
 * The store behind the pending-navigation scan line (src/lib/navigation-pending.ts). Module
 * state is global: every test loads a fresh copy.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Store = typeof import("../navigation-pending");
let store: Store;

beforeEach(async () => {
  vi.resetModules();
  store = await import("../navigation-pending");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("navigation-pending store", () => {
  it("is idle until a link reports a pending navigation, and idle again when it ends", () => {
    expect(store.isNavigationPending()).toBe(false);
    store.reportLinkPending("a", true);
    expect(store.isNavigationPending()).toBe(true);
    store.reportLinkPending("a", false);
    expect(store.isNavigationPending()).toBe(false);
  });

  it("stays pending while any link is pending (a second click before the first one ended)", () => {
    store.reportLinkPending("first", true);
    store.reportLinkPending("second", true);
    store.reportLinkPending("first", false);
    expect(store.isNavigationPending()).toBe(true);
    store.reportLinkPending("second", false);
    expect(store.isNavigationPending()).toBe(false);
  });

  it("keeps a link that unmounted mid-navigation pending until the new location settles it", () => {
    store.reportLinkPending("sheet-link", true);
    store.orphanLinkPending("sheet-link");
    expect(store.isNavigationPending()).toBe(true);
    store.settleOrphanedLinks();
    expect(store.isNavigationPending()).toBe(false);
  });

  it("settles only the orphans, not the links still mounted and pending", () => {
    store.reportLinkPending("gone", true);
    store.orphanLinkPending("gone");
    store.reportLinkPending("mounted", true);
    store.settleOrphanedLinks();
    expect(store.isNavigationPending()).toBe(true);
    store.reportLinkPending("mounted", false);
    expect(store.isNavigationPending()).toBe(false);
  });

  it("gives up on an orphan whose navigation never lands", () => {
    vi.useFakeTimers();
    store.reportLinkPending("lost", true);
    store.orphanLinkPending("lost");
    vi.advanceTimersByTime(store.ORPHAN_TIMEOUT_MS - 1);
    expect(store.isNavigationPending()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(store.isNavigationPending()).toBe(false);
  });

  it("ignores an orphan report for a link that was not pending", () => {
    store.orphanLinkPending("never-clicked");
    expect(store.isNavigationPending()).toBe(false);
  });
});

describe("useNavigationPending", () => {
  it("follows the store and re-renders only when the answer changes", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return store.useNavigationPending();
    });
    expect(result.current).toBe(false);
    const initial = renders;

    act(() => store.reportLinkPending("a", true));
    expect(result.current).toBe(true);
    act(() => {
      store.reportLinkPending("a", true); // already pending: no change
      store.reportLinkPending("b", false); // never pending: no change
    });
    expect(renders).toBe(initial + 1);

    act(() => store.reportLinkPending("a", false));
    expect(result.current).toBe(false);
    expect(renders).toBe(initial + 2);
  });
});
