import { describe, expect, it } from "vitest";

import {
  draftAbout,
  draftChecks,
  emptyOf,
  followedEvents,
  groupCounts,
  groupOf,
  matches,
  nextFilter,
  nextStepOf,
  showsGroup,
  TILES,
  type DetailLike,
  type FollowedLike,
} from "../rules";

const TODAY = "2026-10-16";

describe("the four numbers", () => {
  it("each one filters the list, a second click shows everything again", () => {
    expect(TILES.map((t) => t.filter)).toEqual(["due", "open", "done", "drafts"]);
    expect(nextFilter("all", "due")).toBe("due");
    expect(nextFilter("due", "open")).toBe("open");
    expect(nextFilter("open", "open")).toBe("all");
    expect(showsGroup("all", "done")).toBe(true);
    expect(showsGroup("due", "due")).toBe(true);
    expect(showsGroup("due", "open")).toBe(false);
    expect(showsGroup("drafts", "due")).toBe(false);
  });

  it("searches a store's name, a title or a case number", () => {
    expect(matches("chic", "Robe verte", "TL-2026-0143", "Chic Store")).toBe(true);
    expect(matches("tl-2026", "Robe verte", "TL-2026-0143", null)).toBe(true);
    expect(matches("  ", "anything")).toBe(true);
    expect(matches("sport", "Robe verte", null, "Chic Store")).toBe(false);
  });
});

describe("groupOf / groupCounts", () => {
  it("the numbers count with the list's own rule: a late answer waiting for me is 'à vous'", () => {
    // two refused-parcel claims whose delay passed: status unanswered, a late reply possible (to-do)
    const rows = [
      { status: "unanswered", todo: true },
      { status: "unanswered", todo: true },
      { status: "awaiting_response", todo: false },
      { status: "resolved_by_agreement", todo: false },
    ];
    expect(rows.map((r) => groupOf(r.status, r.todo))).toEqual(["due", "due", "open", "done"]);
    expect(groupCounts(rows)).toEqual({ to_answer: 2, open: 1, finished: 1 });
  });
});

describe("draftChecks", () => {
  const full = {
    about: "store",
    title: "Robe reçue verte",
    text: "La robe commandée rouge est arrivée verte, photos à l'appui.",
    incidentDate: "2026-10-10",
    targetInput: "instagram.com/chic.store.demo",
  };

  it("says what a draft still misses, with the claim window's thresholds", () => {
    expect(draftChecks(full, 1, 1, TODAY).every((c) => c.ok)).toBe(true);
    const empty = draftChecks({}, 0, 1, TODAY);
    expect(empty.map((c) => [c.key, c.ok])).toEqual([
      ["target", false],
      ["story", false],
      ["date", false],
      ["photo", false],
    ]);
    // a draft written elsewhere with odd values: read as missing, never a crash
    const odd = { title: 12, text: null, incidentDate: 5, targetInput: ["x"] } as unknown;
    expect(draftChecks(odd as typeof full, 1, 1, TODAY).filter((c) => c.ok)).toHaveLength(1);
    // a story too short, a date in the future, fewer photos than the setting asks
    const checks = draftChecks({ ...full, text: "Trop court." }, 1, 2, TODAY);
    expect(checks.find((c) => c.key === "story")?.ok).toBe(false);
    expect(checks.find((c) => c.key === "photo")?.ok).toBe(false);
    expect(draftChecks({ ...full, incidentDate: "2026-10-20" }, 1, 1, TODAY)[2].ok).toBe(false);
  });

  it("knows who the draft is about (a store when unsaid)", () => {
    expect(draftAbout({ about: "number" })).toBe("number");
    expect(draftAbout({ about: "company" })).toBe("company");
    expect(draftAbout({})).toBe("store");
    expect(draftAbout({ about: "nonsense" })).toBe("store");
  });
});

describe("nextStepOf", () => {
  const base: DetailLike = {
    status: "awaiting_response",
    viewer_role: "respondent",
    outcome: null,
    open_resolution: null,
    more_evidence_request: null,
    turn: {
      state: "open",
      holder: "respondent",
      deadline: "2026-10-20T12:00:00Z",
      can_write: true,
      late_reply: false,
    },
  };

  it("tells the turn holder to answer or reply before the deadline", () => {
    expect(nextStepOf(base)).toMatchObject({
      key: "yourAnswer",
      tone: "yours",
      cta: "answer",
      until: "2026-10-20T12:00:00Z",
    });
    expect(nextStepOf({ ...base, viewer_role: "claimant" })).toMatchObject({
      key: "yourReply",
      cta: "reply",
    });
    expect(
      nextStepOf({ ...base, viewer_role: "claimant", turn: { ...base.turn, deadline: null } }).key,
    ).toBe("yourReplyOpen");
    expect(nextStepOf({ ...base, turn: { ...base.turn, late_reply: true } }).key).toBe("late");
  });

  it("puts Accepter / Refuser on a proposal waiting for the reader", () => {
    const deal = nextStepOf({
      ...base,
      status: "disputed",
      open_resolution: { proposed_role: "claimant", outcome: "replaced", can_answer: true },
    });
    expect(deal).toMatchObject({ key: "deal", tone: "yours", deal: true, outcome: "replaced" });
    const mine = nextStepOf({
      ...base,
      status: "disputed",
      turn: { ...base.turn, can_write: false, holder: "claimant" },
      open_resolution: { proposed_role: "respondent", outcome: "refunded", can_answer: false },
    });
    expect(mine).toMatchObject({ key: "dealMine", tone: "waiting", deal: false });
  });

  it("waits for the other side, a moderator, or says how it ended", () => {
    const waiting = { ...base.turn, can_write: false, holder: "claimant" };
    expect(nextStepOf({ ...base, status: "disputed", turn: waiting })).toMatchObject({
      key: "awaitOther",
      until: "2026-10-20T12:00:00Z",
    });
    expect(
      nextStepOf({
        ...base,
        status: "submitted",
        viewer_role: "claimant",
        turn: { ...waiting, state: "in_review", holder: null },
      }).key,
    ).toBe("review");
    expect(
      nextStepOf({
        ...base,
        status: "submitted",
        viewer_role: "claimant",
        more_evidence_request: { note: null },
        turn: { ...base.turn, state: "in_review", holder: "claimant" },
      }),
    ).toMatchObject({ key: "proof", cta: "proof" });
    expect(nextStepOf({ ...base, turn: { ...waiting, state: "limit_reached" } }).key).toBe("limit");
    expect(nextStepOf({ ...base, status: "unanswered", turn: waiting }).key).toBe("unanswered");
    expect(
      nextStepOf({ ...base, status: "resolved_by_agreement", outcome: "refunded" }),
    ).toMatchObject({ key: "resolved", tone: "ending", outcome: "refunded", cta: null });
    expect(nextStepOf({ ...base, status: "closed_by_moderation" }).key).toBe("decided");
  });
});

describe("followedEvents", () => {
  const d: FollowedLike = {
    published_at: "2026-09-15T10:00:00Z",
    outcome: null,
    claimant: { kind: "buyer" },
    respondent: { kind: "store" },
    claimant_side: { entries: 2, proofs: 3, last_at: "2026-09-20T10:00:00Z" },
    respondent_side: { entries: 1, proofs: 1, last_at: "2026-09-18T10:00:00Z" },
  };

  it("gives the last three public facts, newest first", () => {
    expect(followedEvents(d).map((e) => [e.key, e.who])).toEqual([
      ["claimant", "buyer"],
      ["respondent", "store"],
      ["published", ""],
    ]);
    const ended = followedEvents({
      ...d,
      outcome: { code: "refunded", at: "2026-09-25T10:00:00Z" },
    });
    expect(ended[0]).toMatchObject({ key: "outcome", outcome: "refunded" });
    expect(ended).toHaveLength(3);
  });

  it("never says the store answered when it did not", () => {
    const silent = followedEvents({
      ...d,
      respondent_side: { entries: 0, proofs: 0, last_at: null },
    });
    expect(silent.map((e) => e.key)).toEqual(["claimant", "published"]);
  });
});

describe("emptyOf", () => {
  const base = {
    nothingYet: false,
    query: "",
    filter: "all" as const,
    tab: "all" as const,
    tabHasAny: true,
    store: false,
  };

  it("says why each list is empty, in the drawing's order", () => {
    expect(emptyOf({ ...base, nothingYet: true })).toBe("newAccount");
    expect(emptyOf({ ...base, nothingYet: true, query: "chic" })).toBe("query");
    expect(emptyOf({ ...base, filter: "drafts" })).toBe("drafts");
    expect(emptyOf({ ...base, tab: "about", tabHasAny: false })).toBe("about");
    expect(emptyOf({ ...base, tab: "about", tabHasAny: false, store: true })).toBe("aboutStore");
    expect(emptyOf({ ...base, tab: "followed", tabHasAny: false })).toBe("followed");
    expect(emptyOf({ ...base, tab: "filed", tabHasAny: false })).toBe("filed");
    expect(emptyOf({ ...base, filter: "due" })).toBe("due");
    expect(emptyOf({ ...base, tab: "about", filter: "open" })).toBe("other");
  });
});
