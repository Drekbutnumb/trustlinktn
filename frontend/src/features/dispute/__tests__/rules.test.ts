import { describe, expect, it } from "vitest";

import {
  communityShareHref,
  daysBetween,
  deadlineOf,
  deliveryReportHref,
  entryTypeFor,
  factOf,
  flatProofs,
  maskedCopyOpens,
  nextPlan,
  originalsWaitForReview,
  segmentsText,
  sideOf,
  sideStats,
  stateKeyOf,
  translatableText,
  turnsOf,
} from "../rules";
import type { Block, Ending, Proposal, ThreadView, Turn } from "../types";
import { entry, makeView, proof } from "./fixtures";

const NOW = Date.parse("2026-09-20T12:00:00Z");

const withBlocks = (view: ThreadView, ...blocks: Block[]): ThreadView => ({
  ...view,
  blocks: [...view.blocks, ...blocks],
});

const turn = (extra: Partial<Turn>): Turn => ({ ...makeView().turn!, ...extra });

const sellerProposal: Proposal = {
  id: "r1",
  by: "seller",
  outcome: "refunded",
  at: "2026-09-17T10:00:00Z",
  canAnswer: true,
  state: "open",
};

const decided: Ending = {
  kind: "decided",
  outcome: "contradicted",
  reason: "Les deux versions restent visibles.",
  at: "2026-09-28T10:00:00Z",
  appealUntil: "2026-10-05T10:00:00Z",
  canAppeal: true,
  appealed: false,
};

describe("segmentsText", () => {
  it("writes masked spans as the given word", () => {
    expect(
      segmentsText(
        [
          { kind: "text", text: "Appelez le " },
          { kind: "mask", what: "phone" },
        ],
        "•••",
      ),
    ).toBe("Appelez le •••");
  });
});

describe("sideStats, flatProofs, turnsOf", () => {
  it("counts each side and numbers proofs in thread order", () => {
    const view = withBlocks(
      makeView(),
      { type: "rule", label: "turn", turn: 2 },
      {
        type: "entry",
        entry: entry({ id: "e2", side: "seller", at: "2026-09-17T10:00:00Z", proofs: [proof(3)] }),
      },
    );
    const stats = sideStats(view);
    expect(stats.buyer).toEqual({ entries: 1, proofs: 2, last: "2026-09-15T09:00:00Z" });
    expect(stats.seller.entries).toBe(1);
    expect(stats.lastEvent).toBe("2026-09-17T10:00:00Z");
    expect(flatProofs(view).map((p) => [p.proof.number, p.side])).toEqual([
      [1, "buyer"],
      [2, "buyer"],
      [3, "seller"],
    ]);
    expect(turnsOf(view)).toBe(2);
  });
});

describe("maskedCopyOpens, originalsWaitForReview", () => {
  it("opens the confirmed masked copy of a picture only when the original stays closed", () => {
    const ev = { viewable: false, shared_with_other_party: true, mime: "image/jpeg" };
    expect(maskedCopyOpens(ev)).toBe(true);
    expect(maskedCopyOpens({ ...ev, viewable: true })).toBe(false);
    expect(maskedCopyOpens({ ...ev, shared_with_other_party: false })).toBe(false);
    expect(maskedCopyOpens({ ...ev, mime: "application/pdf" })).toBe(false);
  });

  it("waits for a moderator while the dispute was only published by the automatic checks", () => {
    expect(originalsWaitForReview({ state: "unverified" })).toBe(true);
    expect(originalsWaitForReview({ state: "final_review" })).toBe(true);
    expect(originalsWaitForReview({ state: "verified" })).toBe(false);
    expect(originalsWaitForReview({ state: "private" })).toBe(false);
  });
});

describe("daysBetween", () => {
  it("counts started days, at least one", () => {
    expect(daysBetween("2026-09-15T09:00:00Z", "2026-09-21T08:00:00Z")).toBe(6);
    expect(daysBetween("2026-09-15T09:00:00Z", "2026-09-15T10:00:00Z")).toBe(1);
  });
});

describe("deadlineOf", () => {
  it("tells the store its own deadline and others the store's", () => {
    expect(deadlineOf(makeView({ viewer: "store" }), NOW)?.key).toBe("yourAnswer");
    expect(deadlineOf(makeView({ viewer: "reporter" }), NOW)?.key).toBe("answerAwaited");
    expect(deadlineOf(makeView({ viewer: "guest" }), NOW)?.key).toBe("answerAwaited");
  });

  it("a store that filed (against a delivery company) is on the seller side", () => {
    const view = (viewer: "reporter" | "store") =>
      makeView({ viewer, reporterSide: "seller", turn: turn({ awaited: "buyer" }) });
    expect(deadlineOf(view("reporter"), NOW)?.key).toBe("replyAwaited");
    expect(deadlineOf(view("store"), NOW)?.key).toBe("yourReply");
  });

  it("says a deadline passed, and nothing about time when not public", () => {
    const late = makeView({ turn: turn({ until: "2026-09-19T12:00:00Z" }) });
    expect(deadlineOf(late, NOW)?.key).toBe("passed");
    expect(deadlineOf(makeView({ state: "private", viewer: "store" }), NOW)?.key).toBe(
      "privateStore",
    );
  });
});

describe("factOf", () => {
  it("hides a private dispute from everyone but the reporter", () => {
    expect(factOf(makeView({ state: "private", viewer: "store" }))).toBe("hidden");
    expect(factOf(makeView({ state: "private", status: "proof" }))).toBe("proofRequested");
  });

  it("states the public state, an open proposal or the ending", () => {
    expect(factOf(makeView({ state: "unverified" }))).toBe("unverified");
    expect(factOf(makeView({ state: "final_review" }))).toBe("finalReview");
    expect(factOf(withBlocks(makeView(), { type: "proposal", proposal: sellerProposal }))).toBe(
      "proposal",
    );
    expect(factOf(makeView({ ending: decided }))).toBe("decided");
  });
});

describe("nextPlan", () => {
  it("gives the turn holder the composer, the other side a wait", () => {
    const storeTurn = makeView({ viewer: "store", turn: turn({ canWrite: true }) });
    expect(nextPlan(storeTurn, false)).toMatchObject({
      key: "yours",
      text: "yourAnswer",
      cta: "answer",
    });
    expect(nextPlan(makeView(), false)).toMatchObject({ key: "waiting", text: "answerAwaited" });
  });

  it("never offers writing in the public view", () => {
    const storeTurn = makeView({
      viewer: "store",
      turn: turn({ canWrite: true, canAdd: true }),
    });
    expect(sideOf(storeTurn, true)).toBeNull();
    expect(nextPlan(storeTurn, true)).toMatchObject({ key: "waiting", cta: null });
  });

  it("puts each reader on its real side when a store filed about a buyer", () => {
    expect(sideOf(makeView({ viewer: "reporter" }), false)).toBe("buyer");
    expect(sideOf(makeView({ viewer: "store" }), false)).toBe("seller");
    expect(sideOf(makeView({ viewer: "reporter", reporterSide: "seller" }), false)).toBe("seller");
    expect(sideOf(makeView({ viewer: "store", reporterSide: "seller" }), false)).toBe("buyer");
  });

  it("asks the reporter to answer the other side's proposal", () => {
    const view = withBlocks(makeView(), { type: "proposal", proposal: sellerProposal });
    expect(nextPlan(view, false)).toMatchObject({ key: "deal", outcome: "refunded" });
    expect(nextPlan({ ...view, viewer: "store" }, false).text).toBe("proposalMine");
  });

  it("offers the ajout while the other side holds the turn", () => {
    expect(nextPlan(makeView({ turn: turn({ canAdd: true }) }), false).cta).toBe("add");
  });

  it("sends a late answer and the limit to their own words", () => {
    const late = makeView({
      viewer: "store",
      status: "unanswered",
      turn: turn({ canWrite: true, late: true }),
    });
    expect(nextPlan(late, false).text).toBe("unansweredStore");
    const limit = makeView({ turn: turn({ limit: true, awaited: null }) });
    expect(nextPlan(limit, false)).toMatchObject({ key: "waitingModerator", text: "limit" });
  });

  it("hides a private dispute and offers the appeal to a party only", () => {
    expect(nextPlan(makeView({ state: "private", viewer: "guest" }), false).key).toBe("hidden");
    const view = makeView({ viewer: "store", ending: decided });
    expect(nextPlan(view, false)).toMatchObject({ key: "ending", cta: "appeal", icon: "scale" });
    expect(nextPlan(view, true).cta).toBeNull();
    expect(nextPlan({ ...view, viewer: "guest" }, false).cta).toBeNull();
  });
});

describe("the page's links", () => {
  it("shares a public dispute in a community through the home's composer", () => {
    expect(communityShareHref("TL-2026-0143")).toBe(
      "/home?feed=community&share_dispute=TL-2026-0143",
    );
  });

  it("offers the delivery report to a party of a parcel problem only", () => {
    const parcel = makeView({ viewer: "reporter", typeCode: "paid_not_received" });
    expect(deliveryReportHref(parcel, false)).toBe("/disputes/new?about=company&related=c-1");
    expect(deliveryReportHref({ ...parcel, viewer: "store" }, false)).toBe(
      "/disputes/new?about=company&related=c-1",
    );
    expect(deliveryReportHref({ ...parcel, viewer: "public" }, false)).toBeNull();
    expect(deliveryReportHref(parcel, true)).toBeNull();
    expect(deliveryReportHref({ ...parcel, typeCode: "wrong_variant" }, false)).toBeNull();
    expect(deliveryReportHref({ ...parcel, typeCode: null }, false)).toBeNull();
    expect(
      deliveryReportHref({ ...parcel, target: { ...parcel.target!, kind: "company" } }, false),
    ).toBeNull();
    expect(deliveryReportHref({ ...parcel, claimId: null }, false)).toBeNull();
  });

  it("translates what the reader sees: the title and the text, masks kept masked", () => {
    expect(
      translatableText({
        title: [{ kind: "text", text: "Robe verte" }],
        text: [
          { kind: "text", text: "Appelez le " },
          { kind: "mask", what: "phone" },
        ],
      }),
    ).toBe("Robe verte\n\nAppelez le •••");
    expect(translatableText({ title: null, text: [] })).toBe("");
  });
});

describe("entryTypeFor", () => {
  it("sends the requested proof as a correction when that is all the claimant may add", () => {
    expect(entryTypeFor("proof", ["correction"])).toBe("correction");
    expect(entryTypeFor("reply", ["correction"])).toBe("correction");
  });

  it("keeps the side's own type first, and correction for an add", () => {
    expect(entryTypeFor("reply", ["response", "correction"])).toBe("response");
    expect(entryTypeFor("proof", ["claim_followup", "correction"])).toBe("claim_followup");
    expect(entryTypeFor("add", ["response", "correction"])).toBe("correction");
    expect(entryTypeFor("reply", [])).toBe("response");
  });
});

describe("a private claim a moderator decided", () => {
  const ending = {
    kind: "decided" as const,
    outcome: "dismissed_out_of_scope",
    reason: "A file shows signs of alteration.",
    at: "2026-11-26T00:39:32Z",
    appealUntil: "2099-12-03T00:39:32Z",
    canAppeal: true,
    appealed: false,
  };

  it("tells the reporter it is decided, never still under review", () => {
    const view = makeView({ state: "private", viewer: "reporter", status: "decided", ending });
    expect(stateKeyOf(view)).toBe("private_decided");
    expect(factOf(view)).toBe("decided");
    expect(deadlineOf(view, Date.parse("2026-11-26T01:00:00Z"))?.key).toBe("decidedAppeal");
  });

  it("keeps it hidden from anyone else", () => {
    const view = makeView({ state: "private", viewer: "store", status: "decided", ending });
    expect(stateKeyOf(view)).toBe("private");
    expect(factOf(view)).toBe("hidden");
  });
});
