import { describe, expect, it } from "vitest";

import type { Counters } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import {
  badgeCount,
  hrefFor,
  initialOf,
  isCurrent,
  menuFor,
  tabsFor,
  ACCOUNT_ACTIONS,
} from "../data";

const COUNTERS: Counters = {
  notifications_unread: 3,
  disputes_to_answer: 1,
  orders_to_act: 2,
  store_to_do: null,
  messages_unread: null,
  saved_unseen: 0,
};

describe("menuFor", () => {
  it("gives every audience the drawing's menu, in order", () => {
    expect(menuFor("buyer").map((i) => i.id)).toEqual([
      "home",
      "check",
      "disputes",
      "orders",
      "messages",
      "communities",
      "saved",
      "profile",
    ]);
    // A store has its dashboard where a buyer has its orders.
    expect(menuFor("store").map((i) => i.id)).toEqual([
      "home",
      "check",
      "disputes",
      "dashboard",
      "messages",
      "communities",
      "saved",
      "profile",
    ]);
    expect(menuFor("guest").map((i) => i.id)).toEqual(["home", "check", "communities"]);
  });

  it("points every item at the new route names", () => {
    const hrefs = Object.fromEntries(menuFor("store").map((i) => [i.id, i.href]));
    expect(hrefs).toMatchObject({
      home: "/home",
      check: "/check",
      disputes: "/disputes",
      dashboard: "/dashboard",
      messages: "/messages",
      communities: "/communities",
      saved: "/saved",
    });
  });
});

describe("badgeCount", () => {
  it("reads the item's number from the counters", () => {
    const [, , disputes, orders, messages] = menuFor("buyer");
    expect(badgeCount(disputes!, COUNTERS)).toBe(1);
    expect(badgeCount(orders!, COUNTERS)).toBe(2);
    // Conversations are not built: null means no badge.
    expect(badgeCount(messages!, COUNTERS)).toBe(0);
  });

  it("shows nothing before the counters load or for an item without a badge", () => {
    const [home, , disputes] = menuFor("buyer");
    expect(badgeCount(disputes!, null)).toBe(0);
    expect(badgeCount(home!, COUNTERS)).toBe(0);
  });
});

describe("hrefFor", () => {
  const dashboard = { id: "dashboard", href: ROUTES.dashboard };
  it("sends a store not verified yet to the new-store page", () => {
    expect(hrefFor(dashboard, { kind: "storeUnverified" })).toBe(ROUTES.setup);
    expect(hrefFor(dashboard, { kind: "storeVerified" })).toBe(ROUTES.dashboard);
    expect(hrefFor(dashboard, null)).toBe(ROUTES.dashboard);
  });
  it("sends Profil to the member's own profile", () => {
    expect(hrefFor({ id: "profile", href: "/profile" }, { handle: "amira" })).toBe(
      "/profile/amira",
    );
    expect(hrefFor({ id: "profile", href: "/profile" }, null)).toBe("/profile");
  });
  it("sends Profil of an account without nickname to Paramètres > Compte, never to a name", () => {
    for (const handle of [null, undefined, ""]) {
      expect(hrefFor({ id: "profile", href: "/profile" }, { handle, kind: "buyer" })).toBe(
        "/settings/account",
      );
    }
  });
});

describe("isCurrent", () => {
  it("lights the item on its page and its children, not on a look-alike path", () => {
    const disputes = menuFor("buyer")[2]!;
    expect(isCurrent(disputes, "/disputes")).toBe(true);
    expect(isCurrent(disputes, "/disputes/abc")).toBe(true);
    expect(isCurrent(disputes, "/disputes-old")).toBe(false);
    expect(isCurrent(disputes, "/home")).toBe(false);
  });

  it("keeps 'Ma boutique' lit on the new-store pages", () => {
    const dashboard = menuFor("store")[3]!;
    expect(isCurrent(dashboard, "/setup")).toBe(true);
  });
});

describe("tabsFor", () => {
  it("gives members the five phone tabs and a guest the three open ones", () => {
    expect(tabsFor("buyer").map((t) => t.id)).toEqual([
      "home",
      "check",
      "claim",
      "communities",
      "profile",
    ]);
    expect(tabsFor("guest").map((t) => t.id)).toEqual(["home", "check", "communities"]);
  });
});

describe("account menu", () => {
  it("has Paramètres, 'Contacter un modérateur' (the ticket window), then Se déconnecter", () => {
    expect(ACCOUNT_ACTIONS.map((a) => a.id)).toEqual(["guide", "settings", "moderator", "signOut"]);
  });

  it("takes the first letter of a nickname for the avatar", () => {
    expect(initialOf("@amira")).toBe("A");
    expect(initialOf("chic.shop")).toBe("C");
    expect(initialOf("")).toBe("");
    expect(initialOf(null)).toBe("");
  });
});
