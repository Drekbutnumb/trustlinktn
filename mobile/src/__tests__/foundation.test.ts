/**
 * The app's foundation: the API client's token flow, the frame's rules, the shared tokens and the
 * fonts. (The website's own logic synced here is tested in frontend/.)
 */
import { createElement } from "react";

import { createApiClient, unwrap } from "@/lib/api/client";
import { saveRefreshToken, storedRefreshToken } from "@/lib/api/refresh";
import { createAuthStore } from "@/lib/auth/session";
import { audienceOf, menuFor, tabsFor } from "@/features/shell/data";
import { dark, light } from "@/shared/tokens";
import { ownWords, Text } from "@/components/ui/Text";
import { directionOf } from "@/lib/i18n";
import { familyFor, fontFamily, hasArabic } from "@/theme/fonts";

// jest hoists this above the imports
jest.mock("@/lib/storage", () => {
  const store = new Map<string, string>();
  return {
    KEYS: {
      refreshToken: "tl_refresh_token",
      deviceKey: "tl_device_key",
      locale: "tl_locale",
      theme: "tl_theme",
      reducedMotion: "tl_reduced_motion",
    },
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    __store: store,
  };
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("API client", () => {
  it("sends the app header and the bearer token", async () => {
    const store = createAuthStore({ channel: false });
    store.setToken("access-1");
    const seen: Request[] = [];
    const client = createApiClient({
      baseUrl: "http://api",
      store,
      fetch: async (r) => {
        seen.push(r);
        return json(200, { ok: true });
      },
    });
    await unwrap(client.GET("/api/v1/me/counters"));
    expect(seen[0]!.headers.get("X-Client-Type")).toBe("app");
    expect(seen[0]!.headers.get("Authorization")).toBe("Bearer access-1");
  });

  it("keeps a refresh token the API sends back", async () => {
    const store = createAuthStore({ channel: false });
    const client = createApiClient({
      baseUrl: "http://api",
      store,
      fetch: async () =>
        json(200, { access_token: "a", refresh_token: "r-from-login", user_id: "u", role: "user" }),
    });
    await unwrap(client.POST("/api/v1/dev/login-as", { body: { key: "chic_owner" } }));
    expect(storedRefreshToken()).toBe("r-from-login");
  });

  it("refreshes once on an expired token and retries with the new one", async () => {
    const store = createAuthStore({ channel: false });
    store.setToken("old");
    saveRefreshToken("r-1");
    const calls: string[] = [];
    const client = createApiClient({
      baseUrl: "http://api",
      store,
      fetch: async (r) => {
        const url = new URL(r.url).pathname;
        calls.push(`${url} ${r.headers.get("Authorization") ?? ""}`);
        if (url === "/api/v1/auth/refresh") {
          expect(await r.json()).toEqual({ refresh_token: "r-1" });
          return json(200, {
            access_token: "new",
            refresh_token: "r-2",
            user_id: "u",
            role: "user",
          });
        }
        return r.headers.get("Authorization") === "Bearer new"
          ? json(200, { ok: true })
          : json(401, { error: { code: "token_expired", message: "expired" } });
      },
    });
    await unwrap(client.GET("/api/v1/me/counters"));
    expect(calls).toEqual([
      "/api/v1/me/counters Bearer old",
      "/api/v1/auth/refresh ",
      "/api/v1/me/counters Bearer new",
    ]);
    expect(store.getAccessToken()).toBe("new");
    expect(storedRefreshToken()).toBe("r-2");
  });

  it("signs out when the refresh is refused", async () => {
    const store = createAuthStore({ channel: false });
    store.setToken("old");
    saveRefreshToken("r-gone");
    const client = createApiClient({
      baseUrl: "http://api",
      store,
      fetch: async (r) =>
        new URL(r.url).pathname === "/api/v1/auth/refresh"
          ? json(401, { error: { code: "unauthorized", message: "no" } })
          : json(401, { error: { code: "token_expired", message: "expired" } }),
    });
    await expect(unwrap(client.GET("/api/v1/me/counters"))).rejects.toMatchObject({ status: 401 });
    expect(store.getSnapshot().status).toBe("signed_out");
    expect(storedRefreshToken()).toBeNull();
  });
});

describe("the frame", () => {
  it("shows the website's phone bar, three places for a guest", () => {
    expect(tabsFor("buyer").map((t) => t.id)).toEqual([
      "home",
      "check",
      "claim",
      "communities",
      "profile",
    ]);
    expect(tabsFor("guest").map((t) => t.id)).toEqual(["home", "check", "communities"]);
  });

  it("puts the rest of the website's menu in Profil: orders for a buyer, Ma boutique for a store", () => {
    expect(menuFor("buyer", false).map((m) => m.id)).toEqual([
      "disputes",
      "orders",
      "messages",
      "saved",
      "settings",
    ]);
    expect(menuFor("store", true).map((m) => m.id)).toEqual([
      "disputes",
      "dashboard",
      "messages",
      "saved",
      "settings",
      "moderation",
    ]);
    expect(menuFor("guest", false)).toEqual([]);
  });

  it("reads the audience like the website", () => {
    expect(audienceOf(null)).toBe("guest");
    expect(audienceOf({ account_type: "store", verified_store: false } as never)).toBe("store");
    expect(audienceOf({ account_type: "buyer", verified_store: true } as never)).toBe("store");
    expect(audienceOf({ account_type: "buyer", verified_store: false } as never)).toBe("buyer");
  });
});

describe("tokens and fonts", () => {
  it("has the same colours and shadows in both themes, all resolved", () => {
    expect(Object.keys(light.colors).sort()).toEqual(Object.keys(dark.colors).sort());
    expect(Object.keys(light.shadows).sort()).toEqual(Object.keys(dark.shadows).sort());
    for (const v of [...Object.values(dark.colors), ...Object.values(light.colors)]) {
      expect(v).not.toMatch(/var\(--/);
    }
  });

  it("picks the face's nearest weight, and the Arabic face in Arabic (never for mono)", () => {
    expect(fontFamily("display", 400, false)).toBe("SpaceGrotesk_500Medium");
    expect(fontFamily("sans", 700, true)).toBe("IBMPlexSansArabic_700Bold");
    expect(fontFamily("mono", 600, true)).toMatch(/^JetBrainsMono_/);
  });

  it("draws Arabic letters of mono words in the Arabic face (JetBrains Mono has none)", () => {
    // the price tag's unit in Arabic: "د.ت" (it came out as another letter, unjoined)
    expect(hasArabic("د.ت")).toBe(true);
    expect(familyFor("mono", 700, true, "د.ت")).toBe("IBMPlexSansArabic_700Bold");
    // even in a French screen, and whatever the weight the mono face has
    expect(familyFor("mono", 600, false, "أحد 18/10")).toBe("IBMPlexSansArabic_600SemiBold");
    // digits, ids and Latin stay mono, in Arabic too
    expect(hasArabic("ORD-7KFCZM · 96")).toBe(false);
    expect(familyFor("mono", 700, true, "96 DT")).toBe("JetBrainsMono_700Bold");
    expect(familyFor("mono", 400, true, null)).toBe("JetBrainsMono_400Regular");
    // the other faces as before
    expect(familyFor("sans", 400, true, "Chic Store")).toBe("IBMPlexSansArabic_400Regular");
    expect(familyFor("display", 700, false, "د.ت")).toBe("SpaceGrotesk_700Bold");
  });

  it("reads the direction someone's words are written in, from their first letter that has one", () => {
    // a French message in an Arabic row is cut at its end, not its start
    expect(directionOf("Bonjour, appelez-moi au •• ••• •••")).toBe("ltr");
    expect(directionOf("« Été » 2026")).toBe("ltr");
    expect(directionOf("12/10 : شكرا، وصل الطرد")).toBe("rtl");
    expect(directionOf("3ayechek, ta3mel livraison l Sfax ?")).toBe("ltr");
    expect(directionOf("96 · 18/10")).toBeNull();
  });

  it("reads the words a text draws itself, not those of a text inside it", () => {
    const inner = createElement(Text, null, "د.ت");
    expect(ownWords("د.ت")).toBe("د.ت");
    expect(ownWords(96)).toBe("96");
    expect(ownWords(["96", " ", "د.ت"])).toBe("96 د.ت");
    expect(ownWords(["96 ", inner])).toBe("96 ");
    expect(ownWords(null)).toBeNull();
    expect(ownWords([inner])).toBeNull();
  });
});
