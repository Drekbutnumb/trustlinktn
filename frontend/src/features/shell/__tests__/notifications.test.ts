import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  dayGroup,
  groupByDate,
  groupByDay,
  KINDS,
  notificationHref,
  viewOf,
} from "../notifications";

const note = (kind: string, payload: Record<string, unknown> = {}, read = false) => ({
  id: `n-${kind}`,
  kind,
  payload,
  read,
  created_at: "2026-10-03T09:00:00Z",
});

describe("viewOf", () => {
  it("words every kind of the API map with a sentence of the catalog", () => {
    const kinds = [
      "claim.approved",
      "claim.response",
      "claim.proposal",
      "claim.outcome",
      "claim.reopened",
      "claim.deadline_soon",
      "claim.evidence_requested",
      "claim.pulled_back",
      "appeal.decided",
      "sanction.imposed",
      "photo_used_elsewhere",
      "order.received",
      "order.not_received",
      "rating.new",
      "rating.replied",
      "rating.decided",
      "community.comment",
      "community.reply",
      "community.answer_accepted",
      "content.hidden",
      "content.removed",
      "content.restored",
      "content.report_decided",
      "order.placed",
      "order.confirmed",
      "order.declined",
      "order.shipped",
      "order.delivered",
      "order.returned",
      "order.not_picked_up",
      "order.expired",
      "order.auto_received",
      "order.outcome_shown",
      "order.cancelled",
      "order.contested",
      "product.back_in_stock",
      "product.approved",
      "product.refused",
      "product.removed",
      "product.comment",
      "product.reply",
      "message.new",
      "ticket.answered",
      "ticket.status",
    ];
    const sentences = fr.shell.notifications as Record<string, string>;
    for (const kind of kinds) {
      const view = viewOf(note(kind));
      expect(view.key, kind).not.toBe("unknown");
      expect(sentences[view.key], kind).toBeTruthy();
    }
  });

  it("says when a claim went out after the automatic checks only", () => {
    expect(viewOf(note("claim.approved", { fast_tracked: true })).key).toBe("claimApprovedFast");
  });

  it("reads an unknown kind as a plain update", () => {
    const view = viewOf(note("something.new"));
    expect(view.key).toBe("unknown");
    expect(view.icon).toBe("bell");
  });

  it("never prints a label word: the sentences describe what happened", () => {
    const all = Object.values(fr.shell.notifications as Record<string, string>).join(" ");
    expect(all).not.toMatch(/arnaque|escroc|fraude|voleur|coupable|scam/i);
  });
});

/**
 * The backend's groups file lists every kind it sends (a group, a fixed kind or `bell_only`):
 * each one must have its sentence here, so no row reads "Mise à jour." Skipped when the backend
 * checkout is not beside the frontend.
 */
describe("the kinds the backend sends", () => {
  const groupsPath = resolve(
    process.cwd(),
    "../backend/app/services/preferences/data/notification_groups.json",
  );

  it.skipIf(!existsSync(groupsPath))("all have a sentence and an icon, and nothing more", () => {
    const file = JSON.parse(readFileSync(groupsPath, "utf8")) as {
      fixed: Record<string, unknown>;
      bell_only: Record<string, unknown>;
      audiences: Record<string, { kinds: string[] }[]>;
    };
    const sent = new Set<string>([
      ...Object.keys(file.fixed),
      ...Object.keys(file.bell_only),
      ...Object.values(file.audiences).flatMap((groups) => groups.flatMap((g) => g.kinds)),
    ]);
    expect(sent.size).toBeGreaterThan(60);
    const missing = [...sent].filter((kind) => !(kind in KINDS)).sort();
    expect(missing).toEqual([]);
    const extra = Object.keys(KINDS)
      .filter((kind) => !sent.has(kind))
      .sort();
    expect(extra).toEqual([]);
  });

  it("words each kind in the three languages", () => {
    const catalogs = { fr, ar, en } as Record<string, { shell: { notifications: object } }>;
    for (const [locale, messages] of Object.entries(catalogs)) {
      const sentences = messages.shell.notifications as Record<string, string>;
      for (const [kind, look] of Object.entries(KINDS)) {
        expect(sentences[look.key], `${locale} ${kind}`).toBeTruthy();
      }
    }
  });
});

describe("notificationHref", () => {
  it("opens the thread, the order or the post the payload names", () => {
    expect(notificationHref({ claim_id: "c1" })).toBe("/disputes/c1");
    expect(notificationHref({ order_id: "o1" })).toBe("/orders/o1");
    expect(notificationHref({ profile_id: "p1", challenge_id: "c1" })).toBe("/setup");
    expect(notificationHref({ post_id: "p1", comment_id: "x" })).toBe("/posts/p1");
    expect(notificationHref({ product_id: "x1", options: null })).toBe("/products/x1");
    expect(notificationHref({ conversation_id: "c9" })).toBe("/messages?c=c9");
    expect(notificationHref({ nothing: "x" })).toBeNull();
  });

  it("opens a followed store's new product, not the new-store page", () => {
    expect(notificationHref({ profile_id: "p1", product_id: "x1" }, "store.new_product")).toBe(
      "/products/x1",
    );
  });

  it("follows the backend's table for the kinds with a page of their own", () => {
    expect(notificationHref({ profile_id: "p1", date: "2026-10-16" }, "store.daily_summary")).toBe(
      "/dashboard",
    );
    expect(notificationHref({ profile_id: "p1" }, "store.weekly_summary")).toBe("/dashboard");
    expect(notificationHref({ rating_id: "r1" }, "rating.new")).toBe(
      "/dashboard/reputation?sub=reviews",
    );
    expect(notificationHref({ rating_id: "r1", order_id: "o1" }, "rating.replied")).toBe(
      "/orders/o1",
    );
    expect(notificationHref({ rating_id: "r1" }, "rating.decided")).toBe("/orders");
    expect(notificationHref({ rating_id: "r1", media_id: "m" }, "review.photo_hidden")).toBe(
      "/orders",
    );
    expect(notificationHref({ export_id: "e1" }, "account.data_export_ready")).toBe(
      "/settings/privacy",
    );
    expect(notificationHref({ order_id: "o1", day: "2026-10-20" }, "order.another_day")).toBe(
      "/orders/o1",
    );
    expect(notificationHref({ product_id: "x1", left: 2 }, "product.low_stock")).toBe(
      "/dashboard/stock",
    );
    expect(notificationHref({ profile_id: "p1" }, "store.cash_waiting")).toBe(
      "/dashboard/delivery",
    );
    expect(notificationHref({ profile_id: "p1" }, "store.verification_ending")).toBe("/setup");
    expect(notificationHref({ profile_id: "p1" }, "store.verification_lapsed")).toBe("/setup");
  });

  it("makes the plain rows links: tickets, restrictions, appeals, photos", () => {
    expect(notificationHref({ ticket_id: "t1" }, "ticket.answered")).toBe("/settings/tickets");
    expect(notificationHref({ sanction_id: "s1" }, "sanction.imposed")).toBe(
      "/settings/restrictions",
    );
    expect(notificationHref({ appeal_id: "a1", target_id: "x" }, "appeal.decided")).toBe(
      "/settings/restrictions",
    );
    expect(
      notificationHref({ original_image_id: "i1", copy_image_id: "i2" }, "photo_used_elsewhere"),
    ).toBe("/dashboard/products");
  });

  it("opens the community view of the home, on the community when its slug is a slug", () => {
    expect(
      notificationHref({ community_id: "c", slug: "livraison" }, "community.animateur_named"),
    ).toBe("/home?feed=community&community=livraison");
    expect(notificationHref({ slug: "../x?y" }, "community.animateur_named")).toBe(
      "/home?feed=community",
    );
    expect(
      notificationHref({ proposal_id: "p", decision: "refused" }, "community.proposal_decided"),
    ).toBe("/home?feed=community");
    expect(notificationHref({ slug: "livraison" }, "community.animateur_removed")).toBe(
      "/home?feed=community",
    );
  });
});

describe("groupByDate", () => {
  const now = new Date("2026-10-16T10:00:00Z");
  it("keeps one group per Tunisian day, newest first, as the list arrived", () => {
    const at = (iso: string, id: string) =>
      viewOf({ id, kind: "claim.response", payload: {}, read: true, created_at: iso });
    const groups = groupByDate(
      [
        at("2026-10-16T09:00:00Z", "a"),
        at("2026-10-15T23:30:00Z", "b"), // 00:30 on the 16th in Tunis
        at("2026-10-15T12:00:00Z", "c"),
        at("2026-10-12T12:00:00Z", "d"),
        at("2026-10-12T08:00:00Z", "e"),
      ],
      now,
    );
    expect(groups.map((g) => [g.day, g.group, g.items.map((i) => i.id).join("")])).toEqual([
      ["2026-10-16", "today", "ab"],
      ["2026-10-15", "yesterday", "c"],
      ["2026-10-12", "earlier", "de"],
    ]);
  });
});

describe("dayGroup", () => {
  const now = new Date("2026-10-03T10:00:00Z"); // 11:00 in Tunis
  it("groups by the Tunisian day", () => {
    expect(dayGroup(new Date("2026-10-03T00:30:00Z"), now)).toBe("today");
    // 23:30 UTC on the 2nd is 00:30 on the 3rd in Tunis.
    expect(dayGroup(new Date("2026-10-02T23:30:00Z"), now)).toBe("today");
    expect(dayGroup(new Date("2026-10-02T12:00:00Z"), now)).toBe("yesterday");
    expect(dayGroup(new Date("2026-09-30T12:00:00Z"), now)).toBe("earlier");
  });

  it("leaves empty groups out", () => {
    const today = viewOf({ ...note("claim.response"), created_at: "2026-10-03T08:00:00Z" });
    expect(groupByDay([today], now).map((g) => g.group)).toEqual(["today"]);
  });
});
