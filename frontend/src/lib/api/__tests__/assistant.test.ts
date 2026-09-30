// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { locales } from "@/i18n/routing";

import { authStore } from "../../auth/session";
import { assistantHelpTopics, assistantLanguage, pageRoute, type HelpTopic } from "../assistant";
import { envelope, json, routedFetch } from "./helpers";

const TOPICS: HelpTopic[] = [
  {
    id: "file-claim",
    title: "Déposer une réclamation",
    answer: "Depuis votre compte, avec vos preuves.",
    actions: [{ id: "a1", label: "Déposer une réclamation", route: "/claims/new" }],
  },
];

// The helper uses the app-wide `api` (default origin outside the browser) and the
// app-wide store; the fetch global is stubbed per test.
beforeEach(() => {
  authStore.reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  authStore.reset();
});

describe("pageRoute", () => {
  it("drops the query string, the hash and a trailing slash", () => {
    expect(pageRoute("/claims/123?tab=x#top")).toBe("/claims/123");
    expect(pageRoute("/delivery/")).toBe("/delivery");
    expect(pageRoute("claims/new")).toBe("/claims/new");
    expect(pageRoute("")).toBe("/");
    expect(pageRoute("/?q=instagram.com/x")).toBe("/");
  });

  it("strips the prefix of every locale of the app (one list: src/i18n/routing.ts)", () => {
    for (const locale of locales) {
      expect(pageRoute(`/${locale}`), locale).toBe("/");
      expect(pageRoute(`/${locale}/claims/123?tab=x`), locale).toBe("/claims/123");
    }
  });

  it("keeps a first segment that only starts like a locale", () => {
    expect(pageRoute("/england")).toBe("/england");
    expect(pageRoute("/archive/ar")).toBe("/archive/ar");
  });
});

describe("assistantLanguage", () => {
  it("passes a locale the assistant speaks", () => {
    expect(assistantLanguage("fr")).toBe("fr");
    expect(assistantLanguage("ar")).toBe("ar");
    expect(assistantLanguage("en")).toBe("en");
  });

  it("gives null for any other locale, so the backend picks the language", () => {
    expect(assistantLanguage("it")).toBeNull();
    expect(assistantLanguage("")).toBeNull();
    expect(assistantLanguage("FR")).toBeNull();
    // Not a key inherited from Object.prototype either.
    expect(assistantLanguage("toString")).toBeNull();
  });
});

describe("assistantHelpTopics", () => {
  it("GETs the help center in the given language", async () => {
    const net = routedFetch({ "/api/v1/ai/help/topics": () => json(200, TOPICS) });
    vi.stubGlobal("fetch", net.fetch);

    await expect(assistantHelpTopics("fr")).resolves.toEqual(TOPICS);

    expect(net.calls).toHaveLength(1);
    expect(net.calls[0].method).toBe("GET");
    expect(net.calls[0].url).toBe("http://127.0.0.1:8000/api/v1/ai/help/topics?lang=fr");
  });

  it("lets the backend pick the language when none is given (the module probe)", async () => {
    const net = routedFetch({ "/api/v1/ai/help/topics": () => json(200, []) });
    vi.stubGlobal("fetch", net.fetch);

    await expect(assistantHelpTopics()).resolves.toEqual([]);
    expect(net.calls[0].url).toBe("http://127.0.0.1:8000/api/v1/ai/help/topics");
  });

  it("resolves null when the AI module is off (404, no /ai route at all)", async () => {
    const net = routedFetch({ "/api/v1/ai/help/topics": () => envelope(404, "not_found") });
    vi.stubGlobal("fetch", net.fetch);

    await expect(assistantHelpTopics("fr")).resolves.toBeNull();
  });

  it("rethrows any other error as an ApiError", async () => {
    const net = routedFetch({
      "/api/v1/ai/help/topics": () => envelope(429, "rate_limited", { retry_after_seconds: 30 }),
    });
    vi.stubGlobal("fetch", net.fetch);

    await expect(assistantHelpTopics("fr")).rejects.toMatchObject({
      name: "ApiError",
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: 30,
    });
  });
});
