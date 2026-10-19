import { beforeEach, describe, expect, it } from "@jest/globals";

import { ApiError } from "@/lib/api/errors";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import {
  bindOfflineToAuth,
  clearOffline,
  isOfflineError,
  memoryBackend,
  noteStartedOffline,
  OFFLINE_KEYS,
  offlineEnabled,
  offlineOwner,
  readOffline,
  saveOffline,
  setOfflineBackend,
  setOfflineEnabled,
  setOfflineOwner,
  startedOfflineNow,
  webBackend,
  withOffline,
  type OfflineBackend,
} from "@/lib/offline";

const mockValues = new Map<string, string>();

jest.mock("@/lib/storage", () => ({
  KEYS: { offlineOff: "tl_offline_off", offlineOwner: "tl_offline_owner" },
  getItem: (k: string) => mockValues.get(k) ?? null,
  setItem: (k: string, v: string) => void mockValues.set(k, v),
  removeItem: (k: string) => void mockValues.delete(k),
}));

const offline = () =>
  new ApiError({ status: 0, code: "network_error", message: "Network request failed" });

let files: OfflineBackend;

beforeEach(() => {
  mockValues.clear();
  files = memoryBackend();
  setOfflineBackend(files);
  setOfflineOwner("u1");
  noteStartedOffline(false);
});

describe("the offline copy", () => {
  it("keeps the last answer for its owner, with the time it was saved", () => {
    expect(saveOffline("orders", [{ id: "o1" }], 1_000)).toBe(true);
    expect(readOffline("orders")).toEqual({ value: [{ id: "o1" }], at: 1_000 });
    expect(readOffline("checks")).toBeNull();
  });

  it("keeps nothing without an owner or when the switch is off", () => {
    setOfflineOwner(null);
    expect(saveOffline("orders", [])).toBe(false);
    setOfflineOwner("u1");
    saveOffline("orders", [1]);
    setOfflineEnabled(false);
    expect(offlineEnabled()).toBe(false);
    expect(readOffline("orders")).toBeNull();
    expect(files.names()).toEqual([]);
    expect(saveOffline("orders", [2])).toBe(false);
    setOfflineEnabled(true);
    expect(saveOffline("orders", [3])).toBe(true);
  });

  it("wipes everything when another account opens the phone", () => {
    saveOffline("orders", [1]);
    setOfflineOwner("u2");
    expect(files.names()).toEqual([]);
    expect(readOffline("orders")).toBeNull();
    saveOffline("orders", [1]);
    mockValues.set("tl_offline_owner", "u3");
    expect(readOffline("orders")).toBeNull();
    expect(files.names()).toEqual([]);
  });

  it("ignores a broken or older file", () => {
    files.write("orders.json", "{not json");
    expect(readOffline("orders")).toBeNull();
    files.write("orders.json", JSON.stringify({ v: 0, owner: "u1", key: "orders", at: 1 }));
    expect(readOffline("orders")).toBeNull();
  });

  it("keeps only the newest orders and reports", () => {
    for (let i = 0; i < 33; i += 1) saveOffline(OFFLINE_KEYS.order(`o${i}`), { i }, i);
    for (let i = 0; i < 22; i += 1) saveOffline(OFFLINE_KEYS.report(`https://x.tn/${i}`), {}, i);
    const names = files.names();
    expect(names.filter((n) => n.startsWith("order-"))).toHaveLength(30);
    expect(names.filter((n) => n.startsWith("report-"))).toHaveLength(20);
    expect(readOffline(OFFLINE_KEYS.order("o0"))).toBeNull();
    expect(readOffline(OFFLINE_KEYS.order("o32"))).toEqual({ value: { i: 32 }, at: 32 });
    expect(OFFLINE_KEYS.report(" HTTPS://x.tn/1 ")).toBe(OFFLINE_KEYS.report("https://x.tn/1"));
  });

  it("clears on demand", () => {
    saveOffline("orders", [1]);
    clearOffline();
    expect(files.names()).toEqual([]);
  });
});

describe("loading with the offline copy", () => {
  it("saves a fresh answer and says it is fresh", async () => {
    await expect(withOffline("orders", async () => [1])).resolves.toEqual({
      value: [1],
      offlineAt: null,
    });
    expect(readOffline("orders")?.value).toEqual([1]);
  });

  it("gives the saved copy and its time when the network is down", async () => {
    saveOffline("orders", [1], 5_000);
    await expect(withOffline("orders", () => Promise.reject(offline()))).resolves.toEqual({
      value: [1],
      offlineAt: 5_000,
    });
  });

  it("never hides a real error, and fails when nothing is saved", async () => {
    saveOffline("orders", [1]);
    const server = new ApiError({ status: 503, code: "network_error", message: "down" });
    await expect(withOffline("orders", () => Promise.reject(server))).rejects.toBe(server);
    await expect(withOffline("checks", () => Promise.reject(offline()))).rejects.toBeInstanceOf(
      ApiError,
    );
  });

  it("saves only what it is told to keep", async () => {
    await withOffline(
      "report-x",
      async () => ({ store: null }),
      () => undefined,
    );
    expect(readOffline("report-x")).toBeNull();
  });

  it("tells a dropped network from other failures", () => {
    expect(isOfflineError(offline())).toBe(true);
    expect(isOfflineError(new TypeError("Network request failed"))).toBe(true);
    expect(isOfflineError(new ApiError({ status: 0, code: "aborted", message: "x" }))).toBe(false);
    expect(isOfflineError(new ApiError({ status: 404, code: "not_found", message: "x" }))).toBe(
      false,
    );
  });
});

describe("the session and the copy", () => {
  const user = (id: string) => ({ id }) as AuthUser;

  it("wipes the copy at sign-out and on an account switch", () => {
    const store = createAuthStore();
    const stop = bindOfflineToAuth(store);
    store.setSession({ accessToken: "a", user: user("u1") });
    saveOffline("orders", [1]);
    store.setSession({ accessToken: "b", user: user("u2") });
    expect(offlineOwner()).toBe("u2");
    expect(readOffline("orders")).toBeNull();
    saveOffline("orders", [2]);
    store.markSignedOut();
    expect(offlineOwner()).toBeNull();
    expect(files.names()).toEqual([]);
    stop();
  });

  it("remembers an offline start until the session is back", () => {
    const store = createAuthStore();
    const stop = bindOfflineToAuth(store);
    noteStartedOffline(true);
    expect(startedOfflineNow()).toBe(true);
    store.setSession({ accessToken: "a", user: user("u1") });
    expect(startedOfflineNow()).toBe(false);
    stop();
  });

  it("stores the copy in the browser's storage on the web preview", () => {
    const data = new Map<string, string>();
    const storage = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
    } as Storage;
    data.set("tl_theme", "dark");
    const web = webBackend(storage);
    web.write("orders.json", "{}");
    expect(web.read("orders.json")).toBe("{}");
    expect(web.names()).toEqual(["orders.json"]);
    web.clear();
    expect([...data.keys()]).toEqual(["tl_theme"]);
  });
});
