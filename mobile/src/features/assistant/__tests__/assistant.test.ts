import { beforeEach, describe, expect, it } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

import { ApiError, ApiErrorCode } from "@/lib/api";

import { assistantLanguage, isAssistantOff, pageRoute } from "../api";
import {
  canRate,
  chatReducer,
  cleanMessage,
  errorKind,
  initialChatState,
  logItems,
  messageFromStored,
  replyFromAnswer,
  type ChatState,
} from "../chat";
import {
  ACTION_ROUTES,
  actionLink,
  actionTarget,
  appRoutePatterns,
  assistantHref,
  engineLabelKey,
  routeExists,
  type ActionContext,
  type RoutePattern,
  type SitemapNode,
} from "../data";
import { chatStore } from "../store";
import type { AssistantAnswer, AssistantReply } from "../types";

const MOBILE = path.resolve(__dirname, "../../../..");
const REPO = path.resolve(MOBILE, "..");

/** The app's screens read from src/app, the way Expo Router builds its tree. */
function filePatterns(): RoutePattern[] {
  const out: RoutePattern[] = [];
  const walk = (dir: string, segments: string[]) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        walk(path.join(dir, entry.name), [...segments, entry.name]);
        continue;
      }
      const name = entry.name.replace(/\.tsx?$/, "");
      if (name === entry.name || name.startsWith("_") || name.startsWith("+")) continue;
      const all = [...segments, ...(name === "index" ? [] : [name])].filter(
        (s) => !/^\(.+\)$/.test(s),
      );
      out.push(all);
    }
  };
  walk(path.join(MOBILE, "src/app"), []);
  return out;
}

const answer = (over: Partial<AssistantAnswer> = {}): AssistantAnswer => ({
  conversation_id: "c-1",
  message_id: "m-1",
  answer: "Collez le lien de la boutique dans Vérifier.",
  actions: [{ id: "check_store", label: "Vérifier une boutique", route: "/check" }],
  sources: [{ id: "check_store", title: "Vérifier une boutique avant d'acheter" }],
  suggestions: ["Déposer une réclamation"],
  engine: "rules",
  language: "fr",
  ...over,
});

const everything: ActionContext = { routes: null, modules: { communities: true } };

describe("actionTarget: backend route -> phone screen or website page", () => {
  it("translates the help base's routes", () => {
    expect(actionTarget("/check")).toEqual({ kind: "app", pathname: "/check" });
    expect(actionTarget("/check?tab=phone")).toEqual({ kind: "app", pathname: "/check" });
    expect(actionTarget("/claims/new")).toEqual({ kind: "app", pathname: "/disputes/new" });
    expect(actionTarget("/signin")).toEqual({ kind: "app", pathname: "/sign-in" });
    expect(actionTarget("/me")).toEqual({ kind: "app", pathname: "/profile" });
    expect(actionTarget("/me/orders")).toEqual({ kind: "app", pathname: "/orders" });
    expect(actionTarget("/me/claims")).toEqual({ kind: "app", pathname: "/disputes" });
    expect(actionTarget("/notifications")).toEqual({ kind: "app", pathname: "/notifications" });
    expect(actionTarget("/stores/verify")).toEqual({ kind: "app", pathname: "/setup" });
    expect(actionTarget("/store/orders")).toEqual({ kind: "app", pathname: "/dashboard/orders" });
    // "Les niveaux expliqués": the app's own « Comment on vérifie », not the website's landing.
    expect(actionTarget("/help/tiers")).toEqual({ kind: "app", pathname: "/how-we-verify" });
  });

  it("sends what stays on the website to the website", () => {
    expect(actionTarget("/moderation")).toEqual({ kind: "web", pathname: "/moderation" });
  });

  it("keeps the query of a route matched by its path", () => {
    expect(actionTarget("/claims/new?direction=to_delivery")).toEqual({
      kind: "app",
      pathname: "/disputes/new",
      query: { direction: "to_delivery" },
    });
    expect(actionTarget(" /claims/new/?helper=1#top ")).toEqual({
      kind: "app",
      pathname: "/disputes/new",
      query: { helper: "1" },
    });
  });

  it("opens the delivery companies, the help, Ma boutique and its trust card as the website does", () => {
    expect(actionTarget("/check?tab=delivery")).toEqual({ kind: "app", pathname: "/delivery" });
    expect(actionTarget("/help")).toEqual({ kind: "app", pathname: "/settings/help" });
    expect(actionTarget("/me/stores")).toEqual({ kind: "app", pathname: "/dashboard" });
    expect(actionTarget("/store/card")).toEqual({
      kind: "app",
      pathname: "/dashboard/reputation",
      query: { sub: "card" },
    });
  });

  it("has no page for unknown routes or routes without a page", () => {
    for (const route of [
      "/me/appeals",
      "/nowhere",
      "",
      "https://x.test/check",
      "/toString",
      "/constructor",
    ]) {
      expect(actionTarget(route)).toBeNull();
    }
  });

  it("knows every action route of the backend's help base", () => {
    const kb = JSON.parse(
      fs.readFileSync(path.join(REPO, "backend/app/services/ai/data/help_kb.json"), "utf8"),
    ) as { actions: Record<string, { route: string }> };
    const unknown = Object.values(kb.actions)
      .map((a) => a.route)
      .filter((route) => !(route in ACTION_ROUTES) && !(route.split("?")[0]! in ACTION_ROUTES));
    expect(unknown).toEqual([]);
  });

  it("points app buttons only at screens the app has (or one it is about to get)", () => {
    const pending = new Set(["/setup", "/dashboard/orders"]);
    const patterns = filePatterns();
    const missing = Object.values(ACTION_ROUTES)
      .flatMap((t) => (t && t.kind === "app" ? [t.pathname] : []))
      .filter((p) => !pending.has(p) && !routeExists(patterns, p));
    expect(missing).toEqual([]);
  });
});

describe("actionLink: whether a button shows", () => {
  const routes: RoutePattern[] = [
    ["check"],
    ["disputes", "new"],
    ["communities"],
    ["dashboard", "[tab]"],
  ];

  it("builds the app href with its query", () => {
    expect(actionLink("/claims/new?direction=seller_to_buyer", { ...everything, routes })).toEqual({
      kind: "app",
      href: "/disputes/new?direction=seller_to_buyer",
    });
    expect(actionLink("/store/orders", { ...everything, routes })).toEqual({
      kind: "app",
      href: "/dashboard/orders",
    });
  });

  it("hides a screen the app does not have", () => {
    expect(actionLink("/me/orders", { ...everything, routes })).toBeNull();
    expect(actionLink("/stores/verify", { ...everything, routes })).toBeNull();
  });

  it("hides a module that is not known to be on", () => {
    expect(actionLink("/communities", { routes, modules: {} })).toBeNull();
    expect(actionLink("/communities", { routes, modules: { communities: false } })).toBeNull();
    expect(actionLink("/communities", { routes, modules: { communities: true } })).toEqual({
      kind: "app",
      href: "/communities",
    });
  });

  it("opens « Comment on vérifie » in the app once it has the screen", () => {
    expect(actionLink("/help/tiers", { routes: [["how-we-verify"]], modules: {} })).toEqual({
      kind: "app",
      href: "/how-we-verify",
    });
    expect(actionLink("/help/tiers", { routes: [], modules: {} })).toBeNull();
  });

  it("opens the website for its own pages, whatever the app has", () => {
    expect(actionLink("/moderation", { routes: [], modules: {} })).toEqual({
      kind: "web",
      path: "/moderation",
    });
  });
});

describe("the app's screens from Expo Router's tree", () => {
  const node = (
    href: string,
    filename: string,
    children: SitemapNode[] = [],
    extra: Partial<SitemapNode> = {},
  ): SitemapNode => ({
    href,
    filename,
    isInternal: false,
    isGenerated: false,
    children,
    ...extra,
  });

  it("keeps the screens, drops groups, layouts, generated routes and catch-alls", () => {
    const tree = node("/", "./_layout.tsx", [
      node("/(tabs)", "(tabs)/_layout.tsx", [
        node("/(tabs)/home", "home.tsx"),
        node("/(tabs)/check", "check.tsx"),
      ]),
      node("/disputes/[id]", "disputes/[id].tsx"),
      node("/", "index.tsx"),
      node("/_sitemap", "_sitemap.tsx", [], { isGenerated: true }),
      node("/+not-found", "+not-found.tsx"),
      node("/[...rest]/1", "[...rest].tsx"),
    ]);
    const patterns = appRoutePatterns(tree)!;
    expect(patterns).toEqual([["home"], ["check"], ["disputes", "[id]"], []]);
    expect(routeExists(patterns, "/home")).toBe(true);
    expect(routeExists(patterns, "/disputes/abc")).toBe(true);
    expect(routeExists(patterns, "/disputes")).toBe(false);
    expect(routeExists(patterns, "/")).toBe(true);
    expect(routeExists(patterns, "/anything/else")).toBe(false);
    expect(appRoutePatterns(null)).toBeNull();
  });
});

describe("doors and words", () => {
  it("passes the screen's path along, never its query", () => {
    expect(assistantHref("/orders/42?tab=x")).toBe("/assistant?from=%2Forders%2F42");
    expect(assistantHref(null)).toBe("/assistant");
    expect(assistantHref("/assistant")).toBe("/assistant");
  });

  it("names every engine", () => {
    expect(engineLabelKey("rules")).toBe("engine.rules");
    expect(engineLabelKey("internal")).toBe("engine.internal");
    expect(engineLabelKey("external")).toBe("engine.external");
  });

  it("reduces a path to its route and picks the answer language", () => {
    expect(pageRoute("/en/claims/123?tab=x#y")).toBe("/claims/123");
    expect(pageRoute("orders/")).toBe("/orders");
    expect(pageRoute("")).toBe("/");
    expect(assistantLanguage("ar")).toBe("ar");
    expect(assistantLanguage("de")).toBeNull();
  });

  it("tells a module that is off from a lost conversation", () => {
    expect(isAssistantOff(new ApiError({ status: 404, code: "not_found", message: "x" }))).toBe(
      true,
    );
    expect(
      isAssistantOff(
        new ApiError({ status: 404, code: ApiErrorCode.conversationNotFound, message: "x" }),
      ),
    ).toBe(false);
    expect(
      isAssistantOff(new ApiError({ status: 500, code: "internal_error", message: "x" })),
    ).toBe(false);
  });
});

describe("the conversation's state", () => {
  it("adds the question, then the answer and its thread id", () => {
    let s: ChatState = chatReducer(initialChatState, {
      type: "sent",
      message: { id: "u-1", role: "user", text: "Bonjour" },
    });
    expect(s.status).toBe("sending");
    const reply = replyFromAnswer(answer());
    s = chatReducer(s, { type: "answered", reply, conversationId: "c-1" });
    expect(s).toMatchObject({ status: "idle", conversationId: "c-1" });
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(reply).toMatchObject({
      messageId: "m-1",
      engine: "rules",
      feedback: { helpful: null, pending: false },
    });
  });

  it("keeps a failed send for Réessayer and switches off on 404", () => {
    let s = chatReducer(initialChatState, {
      type: "failed",
      error: { kind: "network", text: "x", retryAfterSeconds: null },
    });
    expect(s.error?.kind).toBe("network");
    s = chatReducer(s, { type: "retrying" });
    expect(s).toMatchObject({ status: "sending", error: null });
    s = chatReducer(s, { type: "unavailable" });
    expect(s).toMatchObject({ status: "idle", available: false });
  });

  it("rates an answer once per value, and resets to a new thread", () => {
    const reply = replyFromAnswer(answer());
    let s = chatReducer(initialChatState, { type: "answered", reply, conversationId: "c-1" });
    expect(canRate(s.messages[0], true)).toBe(true);
    s = chatReducer(s, {
      type: "feedback",
      id: reply.id,
      feedback: { helpful: true, pending: false },
    });
    expect(canRate(s.messages[0], true)).toBe(false);
    expect(canRate(s.messages[0], false)).toBe(true);
    s = chatReducer(s, { type: "reset", conversationId: null });
    expect(s).toEqual(initialChatState);
  });

  it("brings stored messages back, without feedback for questions", () => {
    const user = messageFromStored({
      id: "1",
      role: "user",
      content: "Q",
      actions: [],
      suggestions: [],
      engine: null,
      created_at: "",
    });
    const bot = messageFromStored({
      id: "2",
      role: "assistant",
      content: "A",
      actions: [],
      suggestions: ["S"],
      engine: "rules",
      created_at: "",
    }) as AssistantReply;
    expect(user).toMatchObject({ role: "user", text: "Q" });
    expect(bot).toMatchObject({
      role: "assistant",
      messageId: "2",
      suggestions: ["S"],
      sources: [],
    });
    expect(canRate(user, true)).toBe(false);
  });

  it("cleans a message and names errors", () => {
    expect(cleanMessage("  salut  ", 1000)).toBe("salut");
    expect(cleanMessage("a".repeat(1200), 1000)).toHaveLength(1000);
    expect(cleanMessage("   ", 1000)).toBe("");
    expect(
      errorKind(new ApiError({ status: 429, code: ApiErrorCode.rateLimited, message: "x" })),
    ).toBe("rateLimited");
    expect(
      errorKind(new ApiError({ status: 0, code: ApiErrorCode.networkError, message: "x" })),
    ).toBe("network");
    expect(errorKind(new ApiError({ status: 500, code: "x", message: "x" }))).toBe("generic");
  });
});

describe("the log", () => {
  const on = { available: true, off: false, hasTopics: true };

  it("starts with the greeting and the help topics", () => {
    expect(logItems(initialChatState, on).map((i) => i.kind)).toEqual(["greeting", "topics"]);
    expect(logItems(initialChatState, { ...on, hasTopics: false }).map((i) => i.kind)).toEqual([
      "greeting",
    ]);
  });

  it("lists the thread, the typing row and the failed send; the topics go once something was asked", () => {
    const s: ChatState = {
      ...initialChatState,
      status: "sending",
      messages: [{ id: "u-9", role: "user", text: "Q" }],
      error: null,
    };
    expect(logItems(s, on).map((i) => i.kind)).toEqual(["greeting", "message", "pending"]);
    const failed = {
      ...s,
      status: "idle" as const,
      error: { kind: "generic" as const, text: "Q", retryAfterSeconds: null },
    };
    expect(logItems(failed, on).map((i) => i.kind)).toEqual(["greeting", "message", "error"]);
  });

  it("says when the module is off, and offers no topics then", () => {
    expect(
      logItems(initialChatState, { available: false, off: true, hasTopics: true }).map(
        (i) => i.kind,
      ),
    ).toEqual(["greeting", "unavailable"]);
    expect(logItems({ ...initialChatState, status: "restoring" }, on).map((i) => i.kind)).toEqual([
      "greeting",
      "restoring",
    ]);
  });
});

describe("the thread's owner", () => {
  beforeEach(() => chatStore.reset());

  it("keeps the thread for the first person known, drops it for the next", () => {
    chatStore.claim(null);
    chatStore.dispatch({ type: "sent", message: { id: "u-1", role: "user", text: "Q" } });
    const before = chatStore.generation();
    chatStore.claim(null);
    expect(chatStore.getSnapshot().messages).toHaveLength(1);
    chatStore.claim(undefined);
    expect(chatStore.getSnapshot().messages).toHaveLength(1);
    chatStore.claim("user-1");
    expect(chatStore.getSnapshot()).toMatchObject({
      messages: [],
      status: "idle",
      conversationId: null,
    });
    expect(chatStore.generation()).toBe(before + 1);
  });
});
