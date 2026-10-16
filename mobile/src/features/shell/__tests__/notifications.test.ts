/**
 * The notifications on the phone: the website's sentences and links (shared, synced in
 * `web/notifications.ts`) as the app reads them, and the phone's list of days.
 */
import { describe, expect, it } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

import {
  dayGroup,
  markRead,
  NOTIFICATION_KINDS,
  notificationHref,
  notificationRows,
  todayAgo,
  unreadOf,
  viewOf,
} from "../notifications";

const NOW = new Date("2026-10-05T13:00:00Z");
const MOBILE = path.resolve(__dirname, "../../../..");

const note = (
  kind: string,
  payload: Record<string, unknown> = {},
  read = false,
  at = "2026-10-05T09:00:00Z",
) => ({
  id: `n-${kind}-${at}`,
  kind,
  payload,
  read,
  created_at: at,
});

describe("the sentences", () => {
  it("words a kind, marks a fast-tracked approval, and falls back for an unknown kind", () => {
    expect(viewOf(note("claim.response", { claim_id: "c-1" }))).toMatchObject({
      key: "claimResponse",
      icon: "message",
      href: "/disputes/c-1",
      read: false,
    });
    expect(viewOf(note("claim.approved", { fast_tracked: true })).key).toBe("claimApprovedFast");
    expect(viewOf(note("something.new")).key).toBe("unknown");
  });

  it("words the website's new kinds, each with a sentence in the three languages", () => {
    for (const kind of [
      "account.new_sign_in",
      "account.data_export_ready",
      "community.animateur_named",
      "community.animateur_removed",
      "community.proposal_decided",
      "market.close_cheaper",
      "order.another_day",
      "order.cancelled_by_store",
      "order.expected_changed",
      "order.refused",
      "review.photo_hidden",
      "store.daily_summary",
      "store.new_product",
      "store.weekly_summary",
      "product.low_stock",
      "store.cash_waiting",
      "store.verification_ending",
      "store.verification_lapsed",
    ]) {
      expect(NOTIFICATION_KINDS[kind]).toBeDefined();
    }
    for (const l of ["fr", "ar", "en"]) {
      const words = JSON.parse(
        fs.readFileSync(path.join(MOBILE, "src/shared/messages", `${l}.json`), "utf8"),
      ) as { shell: { notifications: Record<string, string> } };
      for (const look of Object.values(NOTIFICATION_KINDS)) {
        expect(typeof words.shell.notifications[look.key]).toBe("string");
      }
      expect(typeof words.shell.notifications.unknown).toBe("string");
    }
  });
});

describe("the links", () => {
  it("links by the ids the payload carries, in the website's (and the backend's) order", () => {
    expect(notificationHref({ profile_id: "p", claim_id: "c" })).toBe("/disputes/c");
    expect(notificationHref({ profile_id: "p" })).toBe("/setup");
    expect(notificationHref({ conversation_id: "a b" })).toBe("/messages?c=a%20b");
    expect(notificationHref({ search_id: "s" })).toBe("/saved");
    expect(notificationHref({ post_id: "p-1" })).toBe("/posts/p-1");
    expect(notificationHref({ case_number: "TL-1" })).toBe("/disputes/TL-1");
    expect(notificationHref({ order_id: "o-1" })).toBe("/orders/o-1");
    // a followed store's new product carries the store too: the product wins
    expect(notificationHref({ product_id: "x", profile_id: "p" })).toBe("/products/x");
    expect(notificationHref({ ticket_id: "t" })).toBe("/settings/tickets");
    expect(notificationHref({ sanction_id: "s" })).toBe("/settings/restrictions");
    expect(notificationHref({ appeal_id: "a" })).toBe("/settings/restrictions");
    expect(notificationHref({ original_image_id: "i" })).toBe("/dashboard/products");
    expect(notificationHref({ export_id: "e" })).toBe("/settings/privacy");
    expect(notificationHref({ proposal_id: "p" })).toBe("/home?feed=community");
    expect(notificationHref({ claim_id: "" })).toBeNull();
  });

  it("opens the page of its kind whatever ids it carries (the backend's KIND_LINKS)", () => {
    const href = (kind: string, payload: Record<string, unknown> = {}) =>
      viewOf(note(kind, payload)).href;
    expect(href("store.daily_summary", { profile_id: "p" })).toBe("/dashboard");
    expect(href("store.weekly_summary")).toBe("/dashboard");
    expect(href("rating.new", { order_id: "o" })).toBe("/dashboard/reputation?sub=reviews");
    expect(href("rating.replied", { order_id: "o-1" })).toBe("/orders/o-1");
    expect(href("rating.decided")).toBe("/orders");
    expect(href("review.photo_hidden")).toBe("/orders");
    expect(href("product.low_stock", { product_id: "x" })).toBe("/dashboard/stock");
    expect(href("store.cash_waiting", { profile_id: "p" })).toBe("/dashboard/delivery");
    expect(href("store.verification_ending", { profile_id: "p" })).toBe("/setup");
    expect(href("store.verification_lapsed")).toBe("/setup");
    expect(href("account.data_export_ready", { export_id: "e" })).toBe("/settings/privacy");
    expect(href("community.proposal_decided", { slug: "mode-tunis" })).toBe(
      "/home?feed=community&community=mode-tunis",
    );
    // a slug that is not one is left out
    expect(href("community.animateur_named", { slug: "../x" })).toBe("/home?feed=community");
    expect(href("community.animateur_removed", { slug: "mode-tunis" })).toBe(
      "/home?feed=community",
    );
  });
});

describe("the list", () => {
  it("groups by the Tunisian day, one box per day, and marks as read", () => {
    expect(dayGroup(new Date("2026-10-05T00:30:00Z"), NOW)).toBe("today");
    expect(dayGroup(new Date("2026-10-04T23:30:00Z"), NOW)).toBe("today"); // 00:30 on the 5th in Tunis (UTC+1)
    expect(dayGroup(new Date("2026-10-04T22:30:00Z"), NOW)).toBe("yesterday"); // 23:30 on the 4th in Tunis
    expect(dayGroup(new Date("2026-10-04T10:00:00Z"), NOW)).toBe("yesterday");
    expect(dayGroup(new Date("2026-09-01T10:00:00Z"), NOW)).toBe("earlier");
    const items = [
      viewOf(note("claim.response", {}, false, "2026-10-05T10:00:00Z")),
      viewOf(note("order.shipped", {}, false, "2026-10-04T10:00:00Z")),
      viewOf(note("order.placed", {}, true, "2026-10-04T09:00:00Z")),
      viewOf(note("message.new", {}, true, "2026-09-02T09:00:00Z")),
      viewOf(note("ticket.status", {}, true, "2026-09-01T09:00:00Z")),
    ];
    const rows = notificationRows(items, NOW);
    expect(
      rows.map((r) =>
        r.type === "day" ? `${r.group}:${r.day}` : `${r.first ? "[" : ""}${r.last ? "]" : ""}`,
      ),
    ).toEqual([
      "today:2026-10-05",
      "[]",
      "yesterday:2026-10-04",
      "[",
      "]",
      // older days each get their own date
      "earlier:2026-09-02",
      "[]",
      "earlier:2026-09-01",
      "[]",
    ]);
    expect(notificationRows([], NOW)).toEqual([]);
    expect(markRead(items, [items[0]!.id]).map((n) => n.read)).toEqual([
      true,
      false,
      true,
      true,
      true,
    ]);
    expect(markRead(items, "all").every((n) => n.read)).toBe(true);
    expect(unreadOf(items)).toBe(2);
    expect(unreadOf(items, 7)).toBe(7); // the counters' number wins (older pages not loaded)
  });

  it("says how long ago today's rows came, without relative time formatting", () => {
    expect(todayAgo(new Date("2026-10-05T12:59:40Z"), NOW)).toEqual({ key: "now" });
    expect(todayAgo(new Date("2026-10-05T12:48:00Z"), NOW)).toEqual({
      key: "minutes",
      values: { n: 12 },
    });
    expect(todayAgo(new Date("2026-10-05T08:10:00Z"), NOW)).toEqual({
      key: "hours",
      values: { n: 4 },
    });
    // a clock a little ahead: never a negative time
    expect(todayAgo(new Date("2026-10-05T13:02:00Z"), NOW)).toEqual({ key: "now" });
  });
});
