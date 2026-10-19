import { describe, expect, it } from "@jest/globals";

import { createAuthStore, type AuthUser } from "@/lib/auth/session";

import {
  ACCOUNT_KEY_START,
  accountTrackerFor,
  identityOf,
  nextAccountKey,
  type AccountKeyState,
} from "../account";

const user = (id: string) => ({ id }) as AuthUser;

describe("identityOf", () => {
  it("is unknown while restoring, a guest when signed out, the account once its profile is there", () => {
    expect(identityOf({ status: "unknown", user: null })).toBeUndefined();
    expect(identityOf({ status: "signed_out", user: null })).toBeNull();
    expect(identityOf({ status: "signed_in", user: null })).toBeUndefined();
    expect(identityOf({ status: "signed_in", user: user("a") })).toBe("a");
  });
});

describe("nextAccountKey", () => {
  const run = (identities: (string | null | undefined)[]): AccountKeyState =>
    identities.reduce<AccountKeyState>((s, id) => nextAccountKey(s, id), ACCOUNT_KEY_START);

  it("adopts the first known identity without a new generation", () => {
    expect(run([undefined, "a"])).toEqual({ owner: "a", generation: 0 });
    expect(run([undefined, null])).toEqual({ owner: null, generation: 0 });
  });

  it("keeps the same state while nothing changes or nothing is known", () => {
    const start = run(["a"]);
    expect(nextAccountKey(start, "a")).toBe(start);
    expect(nextAccountKey(start, undefined)).toBe(start);
  });

  it("counts a new generation for each change of account", () => {
    expect(run(["a", "b"]).generation).toBe(1);
    expect(run(["a", undefined, "b"]).generation).toBe(1);
    expect(run(["a", null, "b"]).generation).toBe(2);
    expect(run([null, "a"]).generation).toBe(1);
  });
});

describe("accountTrackerFor", () => {
  it("follows the auth store: a new token keeps the key until the new profile is there", () => {
    const store = createAuthStore({ channel: false });
    const tracker = accountTrackerFor(store);
    expect(accountTrackerFor(store)).toBe(tracker);
    let calls = 0;
    const stop = tracker.subscribe(() => {
      calls += 1;
    });

    store.setSession({ accessToken: "t-a", user: user("a") });
    expect(tracker.getSnapshot()).toBe(0);

    store.setToken("t-b");
    expect(tracker.getSnapshot()).toBe(0);
    store.setUser(user("b"));
    expect(tracker.getSnapshot()).toBe(1);
    expect(calls).toBe(1);

    store.setUser(user("b"));
    expect(tracker.getSnapshot()).toBe(1);

    store.markSignedOut({ broadcast: false });
    expect(tracker.getSnapshot()).toBe(2);
    store.setSession({ accessToken: "t-a2", user: user("a") });
    expect(tracker.getSnapshot()).toBe(3);
    stop();

    store.setSession({ accessToken: "t-c", user: user("c") });
    tracker.subscribe(() => undefined)();
    expect(tracker.getSnapshot()).toBe(4);
  });
});
