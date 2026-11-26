import { describe, expect, it } from "@jest/globals";

import {
  absoluteSrc,
  bandNoteKey,
  canSend,
  composerForCta,
  composerVoice,
  countdownParts,
  crumbKey,
  ctaKey,
  edgeToken,
  entryTypeFor,
  footerAction,
  inlineComposerKind,
  isClaimId,
  kickerKey,
  lookupName,
  missingKey,
  numbersIn,
  viewTagKey,
  waitTail,
  waitWords,
  withAlpha,
} from "../logic";
import { nextPlan } from "../web/rules";
import type { Block, ThreadView, Turn } from "../web/types";

const turn = (over: Partial<Turn> = {}): Turn => ({
  awaited: "seller",
  until: "2026-10-20T10:00:00Z",
  canWrite: false,
  canAdd: false,
  late: false,
  limit: false,
  ...over,
});

const entry = (side: "buyer" | "seller", turnN: number): Block => ({
  type: "entry",
  entry: {
    id: `${side}${turnN}`,
    side,
    kind: turnN === 0 ? "claim" : "reply",
    turn: turnN,
    at: "2026-10-01T10:00:00Z",
    title: null,
    text: [],
    proofs: [],
  },
});

function view(over: Partial<ThreadView> = {}): ThreadView {
  return {
    claimId: "c1",
    caseNumber: "TL-2026-0001",
    viewer: "reporter",
    state: "unverified",
    status: "awaiting",
    typeLabel: null,
    title: [{ kind: "text", text: "Colis vide" }],
    amount: "80.000",
    currency: "TND",
    incidentDate: "2026-09-30",
    createdAt: "2026-10-01T10:00:00Z",
    target: {
      kind: "store",
      name: "Chic Store",
      initials: "CS",
      platform: "Instagram",
      href: null,
      verified: true,
      link: null,
      reportHref: null,
    },
    order: null,
    claimantSince: 2025,
    blocks: [entry("buyer", 0), { type: "rule", label: "check" }],
    turn: turn(),
    ending: null,
    canPropose: false,
    counts: { entries: 1, proofs: 0 },
    ...over,
  };
}

describe("withAlpha", () => {
  it("adds an alpha byte to a hex token", () => {
    expect(withAlpha("#e8b98a", 0.5)).toBe("#e8b98a80");
    expect(withAlpha("#fff", 1)).toBe("#ffffffff");
  });
  it("replaces the alpha of an rgba token", () => {
    expect(withAlpha("rgba(21, 25, 32, 0.9)", 0.75)).toBe("rgba(21, 25, 32, 0.75)");
    expect(withAlpha("rgb(1,2,3)", 0.2)).toBe("rgba(1, 2, 3, 0.2)");
  });
  it("leaves anything else as it is", () => {
    expect(withAlpha("transparent", 0.5)).toBe("transparent");
  });
});

describe("countdownParts", () => {
  const now = Date.parse("2026-10-17T10:00:00Z");
  it("counts days and hours left", () => {
    expect(countdownParts("2026-10-20T06:30:00Z", now)).toEqual({ d: 2, h: 20 });
  });
  it("is null when past or missing", () => {
    expect(countdownParts("2026-10-17T09:00:00Z", now)).toBeNull();
    expect(countdownParts(null, now)).toBeNull();
    expect(countdownParts("nonsense", now)).toBeNull();
  });
});

describe("absoluteSrc", () => {
  it("prefixes a relative API link with the origin", () => {
    expect(absoluteSrc("/api/v1/public/disputes/TL-1/evidence/1", "http://127.0.0.1:8001/")).toBe(
      "http://127.0.0.1:8001/api/v1/public/disputes/TL-1/evidence/1",
    );
  });
  it("keeps absolute links and null", () => {
    expect(absoluteSrc("https://s3.local/x.jpg", "http://a")).toBe("https://s3.local/x.jpg");
    expect(absoluteSrc(null, "http://a")).toBeNull();
  });
});

describe("ids", () => {
  it("tells a claim id from a case number", () => {
    expect(isClaimId("0193a0b4-1c2d-7e8f-9a0b-1c2d3e4f5a6b")).toBe(true);
    expect(isClaimId("TL-2026-0246")).toBe(false);
  });
});

describe("composer rules", () => {
  it("puts the requested proof or the reader's turn at the end of the thread", () => {
    expect(inlineComposerKind(view(), { cta: "proof" }, "buyer")).toBe("proof");
    expect(
      inlineComposerKind(view({ turn: turn({ canWrite: true }) }), { cta: "reply" }, "buyer"),
    ).toBe("reply");
    expect(
      inlineComposerKind(view({ turn: turn({ canAdd: true }) }), { cta: "add" }, "buyer"),
    ).toBeNull();
    expect(
      inlineComposerKind(view({ turn: turn({ canWrite: true }) }), { cta: "reply" }, null),
    ).toBeNull();
  });
  it("maps each next-step button to its composer", () => {
    expect(composerForCta("answer")).toBe("reply");
    expect(composerForCta("reply")).toBe("reply");
    expect(composerForCta("proof")).toBe("proof");
    expect(composerForCta("add")).toBe("add");
    expect(composerForCta("appeal")).toBeNull();
    expect(composerForCta(null)).toBeNull();
  });
  it("posts an addition as a correction, else the first allowed type", () => {
    expect(entryTypeFor("add", ["response"])).toBe("correction");
    expect(entryTypeFor("reply", ["correction", "rebuttal"])).toBe("rebuttal");
    expect(entryTypeFor("reply", [])).toBe("response");
    expect(entryTypeFor("proof", null)).toBe("response");
  });
  it("words the kicker, the voice and the button like the website", () => {
    expect(kickerKey("reply", "seller", true)).toBe("late");
    expect(kickerKey("reply", "buyer", true)).toBe("reply");
    expect(kickerKey("reply", "seller", false)).toBe("answer");
    expect(kickerKey("add", "buyer", false)).toBe("add");
    expect(composerVoice("reply", "seller")).toBe("seller");
    expect(composerVoice("proof", "buyer")).toBe("proof");
    expect(ctaKey("reply", "buyer", false)).toBe("preview");
    expect(ctaKey("reply", "buyer", true)).toBe("reply");
    expect(ctaKey("reply", "seller", true)).toBe("answer");
    expect(ctaKey("add", "seller", true)).toBe("add");
  });
  it("needs text and a proof, and stops on label words", () => {
    expect(missingKey("", 0, [])).toBe("both");
    expect(missingKey("short", 1, [])).toBe("text");
    expect(missingKey("long enough text", 0, [])).toBe("proof");
    expect(missingKey("long enough text", 1, [])).toBeNull();
    expect(missingKey("", 0, ["word"])).toBeNull();
    expect(canSend("long enough text", 1, [])).toBe(true);
    expect(canSend("long enough text", 1, ["word"])).toBe(false);
    expect(canSend("long enough text", 0, [])).toBe(false);
  });
  it("spots the numbers that will be masked", () => {
    expect(numbersIn("appelez le 22 345 678 ou +216 98.765.432")).toEqual([
      "22 345 678",
      "+216 98.765.432",
    ]);
    expect(numbersIn("rien ici")).toEqual([]);
  });
});

describe("the thread's tail", () => {
  it("waits for the store while the buyer reads", () => {
    expect(waitTail(view(), false)).toEqual({ rule: true });
    expect(waitWords(view(), { awaited: "seller" })).toEqual({ who: "store", text: "reporter" });
  });
  it("has no wait line when the reader writes, it ended, or the reader is awaited", () => {
    expect(waitTail(view(), true)).toBeNull();
    expect(waitTail(view({ turn: turn({ canWrite: true }) }), false)).toBeNull();
    expect(waitTail(view({ viewer: "store" }), false)).toBeNull();
    expect(waitTail(view({ status: "unanswered" }), false)).toBeNull();
  });
  it("needs no TOUR 1 rule when a turn already started", () => {
    const blocks: Block[] = [
      ...view().blocks,
      { type: "rule", label: "turn", turn: 1 },
      entry("seller", 1),
    ];
    expect(
      waitTail(view({ blocks, turn: turn({ awaited: "buyer" }), viewer: "public" }), false),
    ).toEqual({ rule: false });
    expect(waitWords(view({ viewer: "store" }), { awaited: "buyer" })).toEqual({
      who: "buyer",
      text: "store",
    });
    expect(waitWords(view({ viewer: "public", target: null }), { awaited: "seller" })).toEqual({
      who: "store",
      text: "public",
    });
  });
});

describe("band words", () => {
  it("picks the note from the reader's place", () => {
    expect(bandNoteKey(view({ viewer: "guest" }), false)).toBe("guest");
    expect(bandNoteKey(view({ viewer: "public" }), false)).toBeNull();
    expect(bandNoteKey(view(), true)).toBe("asPublic");
    expect(bandNoteKey(view({ state: "private" }), false)).toBe("reporterPrivate");
    expect(bandNoteKey(view({ state: "verified" }), false)).toBe("reporter");
    expect(bandNoteKey(view({ viewer: "store", state: "verified" }), false)).toBe("store");
    expect(bandNoteKey(view({ viewer: "store", state: "private" }), false)).toBeNull();
  });
  it("says the originals wait for a moderator after an automatic publication", () => {
    expect(bandNoteKey(view(), false)).toBe("reporterWaiting");
    expect(bandNoteKey(view({ viewer: "store" }), false)).toBe("storeWaiting");
    expect(bandNoteKey(view({ viewer: "store", state: "final_review" }), false)).toBe(
      "storeWaiting",
    );
    expect(bandNoteKey(view({ viewer: "store" }), true)).toBe("asPublic");
  });
  it("tags the view when there is no switch", () => {
    expect(viewTagKey(view({ viewer: "public" }))).toBe("public");
    expect(viewTagKey(view({ viewer: "public", state: "private" }))).toBe("notYet");
    expect(viewTagKey(view({ viewer: "store", state: "private" }))).toBe("hidden");
    expect(viewTagKey(view({ state: "private" }))).toBe("private");
  });
  it("colours the edge red for a party's own view", () => {
    expect(edgeToken(view(), false)).toBe("red");
    expect(edgeToken(view(), true)).toBe("stepReview");
    expect(edgeToken(view({ viewer: "public", status: "disputed" }), false)).toBe("stepBlue");
    expect(crumbKey("store")).toBe("store");
    expect(crumbKey("guest")).toBe("outside");
  });
});

describe("the footer's action", () => {
  it("is the reader's turn, in red", () => {
    const v = view({ viewer: "store", turn: turn({ canWrite: true }) });
    expect(footerAction(nextPlan(v, false), false)).toEqual({
      kind: "cta",
      cta: "answer",
      red: true,
    });
  });
  it("answers a proposal from the other side", () => {
    const v = view({
      blocks: [
        ...view().blocks,
        {
          type: "proposal",
          proposal: {
            id: "p",
            by: "seller",
            outcome: "refunded",
            at: "2026-10-02T10:00:00Z",
            canAnswer: true,
            state: "open",
          },
        },
      ],
    });
    expect(footerAction(nextPlan(v, false), true)).toEqual({ kind: "deal", outcome: "refunded" });
  });
  it("offers an addition while waiting, and nothing to a reader who is not a party", () => {
    expect(footerAction(nextPlan(view({ turn: turn({ canAdd: true }) }), false), false)).toEqual({
      kind: "cta",
      cta: "add",
      red: false,
    });
    expect(footerAction(nextPlan(view({ viewer: "public" }), false), false)).toBeNull();
  });
});

describe("lookupName", () => {
  const ref = { names: { claim_outcomes: { refunded: { fr: "Remboursé", ar: " ", en: null } } } };
  it("reads the database's word in the reader's language", () => {
    expect(lookupName(ref, "outcomes", "refunded", "fr")).toBe("Remboursé");
  });
  it("is null for a blank, a missing word or no reference", () => {
    expect(lookupName(ref, "outcomes", "refunded", "ar")).toBeNull();
    expect(lookupName(ref, "outcomes", "refunded", "en")).toBeNull();
    expect(lookupName(ref, "claimTypes", "x", "fr")).toBeNull();
    expect(lookupName(null, "outcomes", "refunded", "fr")).toBeNull();
  });
});

describe("the band note of a decided private claim", () => {
  it("says the originals stayed private instead of waiting for a review", () => {
    const decided = {
      viewer: "reporter" as const,
      state: "private" as const,
      ending: {
        kind: "decided" as const,
        outcome: "dismissed_out_of_scope",
        reason: null,
        at: null,
        appealUntil: null,
        canAppeal: false,
        appealed: false,
      },
    };
    expect(bandNoteKey(decided, false)).toBe("reporterDecided");
    expect(bandNoteKey({ viewer: "reporter", state: "private" }, false)).toBe("reporterPrivate");
  });
});
