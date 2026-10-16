import { createAuthStore } from "@/lib/auth/session";

import {
  beforeSignOut,
  createApiClient,
  LOGOUT_PATH,
  onCallDone,
  pathOfUrl,
  type CallDone,
} from "../api/client";

jest.mock("@/lib/storage", () => ({
  KEYS: { refreshToken: "tl_refresh_token" },
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
}));

const BASE = "http://api.test";

function client(fetchImpl: (r: Request) => Promise<Response>) {
  const store = createAuthStore({ channel: false });
  store.setToken("access-1");
  return createApiClient({ baseUrl: BASE, store, fetch: fetchImpl, refresh: false });
}

describe("pathOfUrl", () => {
  it("drops the origin and the query", () => {
    expect(pathOfUrl("http://192.168.137.1:8000/api/v1/auth/logout?x=1")).toBe(LOGOUT_PATH);
    expect(pathOfUrl("https://a.b/api/v1/me#top")).toBe("/api/v1/me");
    expect(pathOfUrl("http://a.b")).toBe("/");
  });
});

describe("beforeSignOut", () => {
  it("runs before the sign-out leaves, with the session still there", async () => {
    const seen: string[] = [];
    const fetchImpl = jest.fn(async (r: Request) => {
      seen.push(`${r.method} ${pathOfUrl(r.url)} ${r.headers.get("Authorization")}`);
      return new Response(null, { status: 204 });
    });
    const api = client(fetchImpl);
    const stop = beforeSignOut(async () => {
      seen.push("hook");
    });
    try {
      await api.POST("/api/v1/auth/logout");
      expect(seen).toEqual(["hook", `POST ${LOGOUT_PATH} Bearer access-1`]);
    } finally {
      stop();
    }
  });

  it("a failing hook never stops the sign-out; other calls never wait for hooks", async () => {
    const fetchImpl = jest.fn(async () => new Response(null, { status: 204 }));
    const api = client(fetchImpl);
    const hook = jest.fn(async () => {
      throw new Error("offline");
    });
    const stop = beforeSignOut(hook);
    try {
      await api.GET("/api/v1/me/counters");
      expect(hook).not.toHaveBeenCalled();
      await api.POST("/api/v1/auth/logout");
      expect(hook).toHaveBeenCalledTimes(1);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      stop();
    }
  });
});

describe("onCallDone", () => {
  it("hears each answer's method, path and status (never its body)", async () => {
    const calls: CallDone[] = [];
    const stop = onCallDone((c) => calls.push(c));
    const api = client(
      async () =>
        new Response(JSON.stringify({ groups: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    try {
      await api.PUT("/api/v1/me/notification-settings", { body: { groups: {} } });
      expect(calls).toEqual([
        { method: "PUT", path: "/api/v1/me/notification-settings", status: 200 },
      ]);
    } finally {
      stop();
    }
    await api.GET("/api/v1/me/counters");
    expect(calls).toHaveLength(1);
  });
});
