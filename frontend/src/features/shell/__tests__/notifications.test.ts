import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import { dayGroup, groupByDay, notificationHref, viewOf } from "../notifications";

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

describe("notificationHref", () => {
  it("opens the thread, the order or the post the payload names", () => {
    expect(notificationHref({ claim_id: "c1" })).toBe("/disputes/c1");
    expect(notificationHref({ order_id: "o1" })).toBe("/orders/o1");
    expect(notificationHref({ profile_id: "p1", challenge_id: "c1" })).toBe("/setup");
    expect(notificationHref({ post_id: "p1", comment_id: "x" })).toBe("/posts/p1");
    expect(notificationHref({ product_id: "x1", options: null })).toBe("/products/x1");
    expect(notificationHref({ conversation_id: "c9" })).toBe("/messages?c=c9");
    expect(notificationHref({ sanction_id: "s1" })).toBeNull();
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
