// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthStore } from "../../auth/session";
import { createApiClient, serverApi, unwrap, unwrapOptional, withProxyRetry } from "../client";
import { ApiError, ApiErrorCode, isApiError } from "../errors";
import { REFRESH_PATH } from "../refresh";
import { ME, envelope, json, routedFetch, tokenOut } from "./helpers";

const BASE = "http://api.test";

function makeStore(token: string | null = "t1") {
  const store = createAuthStore({ channel: false });
  if (token) store.setToken(token);
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request headers", () => {
  it("adds X-Client-Type: web and the bearer token from the store", async () => {
    const net = routedFetch({ "/api/v1/me": () => json(200, ME) });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store: makeStore("tok-1") });

    const me = await unwrap(api.GET("/api/v1/me"));

    expect(me.id).toBe("u1");
    expect(net.calls).toHaveLength(1);
    const request = net.calls[0];
    expect(request.url).toBe(`${BASE}/api/v1/me`);
    expect(request.headers.get("x-client-type")).toBe("web");
    expect(request.headers.get("authorization")).toBe("Bearer tok-1");
    expect(request.credentials).toBe("include");
  });

  it("sends no Authorization header when there is no token", async () => {
    const net = routedFetch({ "/api/v1/reference": () => json(200, { claim_types: [] }) });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store: makeStore(null) });

    await api.GET("/api/v1/reference");

    expect(net.calls[0].headers.has("authorization")).toBe(false);
    expect(net.calls[0].headers.get("x-client-type")).toBe("web");
  });

  it("prefers an explicit token over the store", async () => {
    const net = routedFetch({ "/api/v1/me": () => json(200, ME) });
    const api = createApiClient({
      baseUrl: BASE,
      fetch: net.fetch,
      store: makeStore("store-token"),
      token: () => "explicit",
    });
    await api.GET("/api/v1/me");
    expect(net.calls[0].headers.get("authorization")).toBe("Bearer explicit");
  });
});

describe("unwrap", () => {
  it("throws an ApiError parsed from the envelope on any non-2xx", async () => {
    const net = routedFetch({
      "/api/v1/lookup/store": () =>
        envelope(422, "invalid_identifier", { hint: "not a store link" }),
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store: makeStore(null) });

    const promise = unwrap(api.POST("/api/v1/lookup/store", { body: { url: "x" } }));
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await promise.catch((e: ApiError) => {
      expect(e.status).toBe(422);
      expect(e.code).toBe("invalid_identifier");
      expect(e.details.hint).toBe("not a store link");
    });
  });

  it("resolves undefined on 204", async () => {
    const net = routedFetch({ "/api/v1/auth/logout": () => new Response(null, { status: 204 }) });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store: makeStore("t") });
    await expect(unwrap(api.POST("/api/v1/auth/logout"))).resolves.toBeUndefined();
  });

  it("wraps a fetch failure into network_error", async () => {
    const failing = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const api = createApiClient({ baseUrl: BASE, fetch: failing, store: makeStore(null) });
    const promise = unwrap(api.GET("/api/v1/reference"));
    await expect(promise).rejects.toMatchObject({ code: ApiErrorCode.networkError, status: 0 });
  });

  it("maps the Next rewrite's answer for a backend that is down to network_error", async () => {
    // Exactly what the proxy sends when nothing listens on API_ORIGIN: no envelope, no type.
    const net = routedFetch({
      "/api/v1/lookup/store": () => new Response("Internal Server Error", { status: 500 }),
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store: makeStore(null) });
    const promise = unwrap(api.POST("/api/v1/lookup/store", { body: { url: "instagram.com/x" } }));
    await expect(promise).rejects.toMatchObject({
      code: ApiErrorCode.networkError,
      status: 500,
      isNetworkError: true,
    });
  });

  it("keeps the API's own 500 (with the envelope) as internal_error", async () => {
    const net = routedFetch({ "/api/v1/reference": () => envelope(500, "internal_error") });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store: makeStore(null) });
    await expect(unwrap(api.GET("/api/v1/reference"))).rejects.toMatchObject({
      code: ApiErrorCode.internalError,
      isNetworkError: false,
    });
  });

  it("unwrapOptional turns a 404 into null (module off)", async () => {
    const net = routedFetch({ "/api/v1/community/reference": () => envelope(404, "not_found") });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store: makeStore(null) });
    await expect(unwrapOptional(api.GET("/api/v1/community/reference"))).resolves.toBeNull();
  });
});

describe("401 -> refresh once -> retry once", () => {
  it("refreshes on token_expired, retries with the new token and updates the store", async () => {
    const store = makeStore("old");
    const net = routedFetch({
      "/api/v1/lookup/phone": (request) =>
        request.headers.get("authorization") === "Bearer new"
          ? json(200, { kind: "phone", display: "+216 ** *** *56" })
          : envelope(401, "token_expired"),
      [REFRESH_PATH]: () => json(200, tokenOut("new")),
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    const data = await unwrap(api.POST("/api/v1/lookup/phone", { body: { phone: "20 123 456" } }));

    expect(data.display).toBe("+216 ** *** *56");
    expect(net.calls.map((r) => new URL(r.url).pathname)).toEqual([
      "/api/v1/lookup/phone",
      REFRESH_PATH,
      "/api/v1/lookup/phone",
    ]);
    // The refresh call: POST, no body, web client type, cookie mode.
    const refresh = net.callsTo(REFRESH_PATH)[0];
    expect(refresh.method).toBe("POST");
    expect(refresh.headers.get("x-client-type")).toBe("web");
    expect(refresh.credentials).toBe("include");
    // The retry carries the same JSON body and the new token.
    const [first, retry] = net.callsTo("/api/v1/lookup/phone");
    expect(retry.method).toBe("POST");
    expect(retry.headers.get("authorization")).toBe("Bearer new");
    await expect(retry.text()).resolves.toBe(await first.text());
    expect(store.getSnapshot()).toMatchObject({ status: "signed_in", accessToken: "new" });
  });

  it("marks the store signed out and returns the 401 when the refresh fails", async () => {
    const store = makeStore("old");
    const net = routedFetch({
      "/api/v1/me": () => envelope(401, "token_expired"),
      [REFRESH_PATH]: () => envelope(401, "unauthorized"),
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    const promise = unwrap(api.GET("/api/v1/me"));
    await expect(promise).rejects.toMatchObject({ status: 401, code: "token_expired" });
    expect(net.calls.map((r) => new URL(r.url).pathname)).toEqual(["/api/v1/me", REFRESH_PATH]);
    expect(store.getSnapshot()).toEqual({ status: "signed_out", accessToken: null, user: null });

    // Known signed out: a later 401 auth_required is not refreshed (visitor flow).
    net.calls.length = 0;
    await expect(unwrap(api.GET("/api/v1/me"))).rejects.toMatchObject({ code: "token_expired" });
    expect(net.calls).toHaveLength(1);
  });

  it("does not loop: a retry that is still 401 is returned as is", async () => {
    const store = makeStore("old");
    const net = routedFetch({
      "/api/v1/me": () => envelope(401, "unauthorized"),
      [REFRESH_PATH]: () => json(200, tokenOut("new")),
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    await expect(unwrap(api.GET("/api/v1/me"))).rejects.toMatchObject({ status: 401 });
    expect(net.callsTo(REFRESH_PATH)).toHaveLength(1);
    expect(net.callsTo("/api/v1/me")).toHaveLength(2);
  });

  it("only refreshes for the 401 codes a refresh can fix", async () => {
    const store = makeStore("old");
    const net = routedFetch({
      "/api/v1/auth/otp/verify": () => envelope(401, "otp_invalid"),
      [REFRESH_PATH]: () => json(200, tokenOut("new")),
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    await expect(
      unwrap(
        api.POST("/api/v1/auth/otp/verify", {
          body: { phone: "20123456", code: "000000", platform: "web" },
        }),
      ),
    ).rejects.toMatchObject({ code: "otp_invalid" });
    expect(net.callsTo(REFRESH_PATH)).toHaveLength(0);
  });

  it("shares one refresh between concurrent 401s (single-flight)", async () => {
    const store = makeStore("old");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const net = routedFetch({
      "/api/v1/me": (request) =>
        request.headers.get("authorization") === "Bearer new"
          ? json(200, ME)
          : envelope(401, "token_expired"),
      "/api/v1/reference": (request) =>
        request.headers.get("authorization") === "Bearer new"
          ? json(200, { label_words: [] })
          : envelope(401, "token_expired"),
      [REFRESH_PATH]: async () => {
        await gate;
        return json(200, tokenOut("new"));
      },
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    const both = Promise.all([unwrap(api.GET("/api/v1/me")), unwrap(api.GET("/api/v1/reference"))]);
    // Let both first attempts fail and both reach the refresh gate.
    await vi.waitFor(() => expect(net.callsTo(REFRESH_PATH)).toHaveLength(1));
    release();
    const [me, reference] = await both;

    expect(me.id).toBe("u1");
    expect(reference.label_words).toEqual([]);
    expect(net.callsTo(REFRESH_PATH)).toHaveLength(1);
    expect(net.callsTo("/api/v1/me")).toHaveLength(2);
    expect(net.callsTo("/api/v1/reference")).toHaveLength(2);
  });

  it("retries the refresh once on refresh_superseded (another tab rotated the cookie)", async () => {
    const store = makeStore("old");
    const net = routedFetch({
      "/api/v1/me": (request) =>
        request.headers.get("authorization") === "Bearer new"
          ? json(200, ME)
          : envelope(401, "token_expired"),
      [REFRESH_PATH]: (_request, hit) =>
        hit === 1 ? envelope(401, "refresh_superseded") : json(200, tokenOut("new")),
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    await expect(unwrap(api.GET("/api/v1/me"))).resolves.toMatchObject({ id: "u1" });
    expect(net.callsTo(REFRESH_PATH)).toHaveLength(2);
    expect(store.getAccessToken()).toBe("new");
  });

  it("keeps the original 401 when the backend is unreachable during the refresh", async () => {
    const store = makeStore("old");
    const net = routedFetch({
      "/api/v1/me": () => envelope(401, "token_expired"),
      [REFRESH_PATH]: () => {
        throw new TypeError("fetch failed");
      },
    });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    await expect(unwrap(api.GET("/api/v1/me"))).rejects.toMatchObject({ code: "token_expired" });
    // Not known to be gone: the session stays as it was.
    expect(store.getSnapshot().status).toBe("signed_in");
  });
});

describe("serverApi", () => {
  it("targets the API origin, forwards the cookie header and never refreshes", async () => {
    vi.stubEnv("API_ORIGIN", "http://backend.test:8000/");
    const net = routedFetch({
      "/api/v1/me": (request) =>
        request.headers.get("cookie") === "tl_refresh=abc"
          ? envelope(401, "token_expired")
          : json(200, ME),
      [REFRESH_PATH]: () => json(200, tokenOut("new")),
    });
    vi.stubGlobal("fetch", net.fetch);

    const api = serverApi({ cookie: "tl_refresh=abc", token: "srv" });
    const result = await api.GET("/api/v1/me");

    expect(result.response.status).toBe(401);
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0].url).toBe("http://backend.test:8000/api/v1/me");
    expect(net.calls[0].headers.get("authorization")).toBe("Bearer srv");
    expect(net.calls[0].headers.get("cookie")).toBe("tl_refresh=abc");
    expect(isApiError(await unwrap(Promise.resolve(result)).catch((e) => e))).toBe(true);
  });
});

describe("withProxyRetry", () => {
  const bare500 = () => new Response("Internal Server Error", { status: 500 });
  const envelope500 = () =>
    new Response(JSON.stringify({ error: { code: "internal", message: "x" } }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });

  it("sends a read once more when the proxy answered a bare 500", async () => {
    const calls: string[] = [];
    let n = 0;
    const retrying = withProxyRetry(async (r) => {
      calls.push(r.method);
      n += 1;
      return n === 1 ? bare500() : new Response("{}", { status: 200 });
    }, 0);
    const res = await retrying(new Request("http://x/api/v1/reference"));
    expect(res.status).toBe(200);
    expect(calls).toEqual(["GET", "GET"]);
  });

  it("never repeats a write, and returns the API's own errors as they are", async () => {
    let n = 0;
    const counting = withProxyRetry(async () => {
      n += 1;
      return bare500();
    }, 0);
    await counting(new Request("http://x/api/v1/claims", { method: "POST", body: "{}" }));
    expect(n).toBe(1);

    let m = 0;
    const api = withProxyRetry(async () => {
      m += 1;
      return envelope500();
    }, 0);
    expect((await api(new Request("http://x/api/v1/reference"))).status).toBe(500);
    expect(m).toBe(1);
  });
});

describe("the session restore", () => {
  it("a request sent while this browser restores its session waits, then carries the token", async () => {
    // a browser that holds a session marker (hint.ts): the restore is under way
    vi.stubGlobal("window", { localStorage: { getItem: () => "1" } });
    const net = routedFetch({ "/api/v1/me": () => json(200, ME) });
    const store = createAuthStore({ channel: false });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });

    const pending = unwrap(api.GET("/api/v1/me"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(net.calls).toHaveLength(0);

    store.setToken("tok-2");
    await pending;
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0].headers.get("authorization")).toBe("Bearer tok-2");
  });

  it("a browser without a session marker, and the auth routes, never wait", async () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => null } });
    const net = routedFetch({ "/api/v1/reference": () => json(200, { claim_types: [] }) });
    const store = createAuthStore({ channel: false });
    const api = createApiClient({ baseUrl: BASE, fetch: net.fetch, store });
    await unwrap(api.GET("/api/v1/reference"));
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0].headers.get("authorization")).toBeNull();
  });
});
