// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { devInbox, devLoginAs, devPersonas, type DevPersona } from "@/lib/api";
import { envelope, json, ME, routedFetch, tokenOut } from "@/lib/api/__tests__/helpers";
import { createAuthStore } from "@/lib/auth";

const persona: DevPersona = {
  key: "buyer_amira",
  label: "Amira (buyer)",
  kind: "buyer",
  role: "user",
  phone: "+21622510101",
  can_sign_in: true,
  account: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("devPersonas", () => {
  it("200: the demo accounts", async () => {
    const routes = routedFetch({ "/api/v1/dev/personas": () => json(200, [persona]) });
    vi.stubGlobal("fetch", routes.fetch);
    await expect(devPersonas()).resolves.toEqual([persona]);
  });

  it("404 (demo tools off): null, not an error", async () => {
    vi.stubGlobal("fetch", routedFetch({}).fetch);
    await expect(devPersonas()).resolves.toBeNull();
  });

  it("another failure is thrown (the caller may retry)", async () => {
    const routes = routedFetch({ "/api/v1/dev/personas": () => envelope(500, "internal_error") });
    vi.stubGlobal("fetch", routes.fetch);
    await expect(devPersonas()).rejects.toMatchObject({ status: 500 });
  });
});

describe("devLoginAs", () => {
  it("posts the key as a web client, stores the token, then loads /me", async () => {
    const store = createAuthStore({ channel: false });
    const routes = routedFetch({
      "/api/v1/dev/login-as": () => json(200, tokenOut("tok-amira")),
      "/api/v1/me": () => json(200, ME),
    });
    vi.stubGlobal("fetch", routes.fetch);

    const result = await devLoginAs("buyer_amira", { store });

    const [login] = routes.callsTo("/api/v1/dev/login-as");
    expect(login!.method).toBe("POST");
    expect(login!.headers.get("x-client-type")).toBe("web");
    expect(await login!.json()).toEqual({ key: "buyer_amira" });
    expect(routes.callsTo("/api/v1/me")).toHaveLength(1);
    expect(result.tokens.access_token).toBe("tok-amira");
    expect(result.me).toEqual(ME);
    expect(store.getSnapshot().accessToken).toBe("tok-amira");
  });

  it("a persona without an account: the API error, no token stored", async () => {
    const store = createAuthStore({ channel: false });
    const routes = routedFetch({ "/api/v1/dev/login-as": () => envelope(422, "no_account") });
    vi.stubGlobal("fetch", routes.fetch);

    await expect(devLoginAs("bestdeals_chat", { store })).rejects.toMatchObject({
      code: "no_account",
    });
    expect(store.getSnapshot().accessToken).toBeNull();
  });
});

describe("devInbox", () => {
  it("passes persona and limit as the query", async () => {
    const inbox = [
      {
        at: "2026-09-30T10:00:00Z",
        channel: "sms",
        to: "+21622510101",
        persona: "buyer_amira",
        text: "TrustLinkTN: 482913",
      },
    ];
    const routes = routedFetch({ "/api/v1/dev/inbox": () => json(200, inbox) });
    vi.stubGlobal("fetch", routes.fetch);

    await expect(devInbox({ persona: "buyer_amira", limit: 5 })).resolves.toEqual(inbox);
    const url = new URL(routes.calls[0]!.url);
    expect(url.searchParams.get("persona")).toBe("buyer_amira");
    expect(url.searchParams.get("limit")).toBe("5");

    await devInbox();
    expect(new URL(routes.calls[1]!.url).search).toBe("");
  });
});
