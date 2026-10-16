import { describe, expect, it } from "@jest/globals";

import {
  buildItems,
  buildRows,
  draftTitle,
  eventKey,
  filterFollowed,
  filterRows,
  groupOf,
  groupRows,
  initialsOf,
  lastEvents,
  otherRole,
  sideCounts,
  statusKey,
  tabCounts,
  tileCount,
  timeLeft,
  turnSpan,
  turnsUsed,
  unfoldedId,
  whoOf,
  type Entry,
  type ListInput,
  type Row,
  type Todo,
} from "../data";
import type { ClaimCounts, ClaimDraft, FollowedDispute, MyClaim } from "../web/api";

const claim = (id: string, over: Partial<MyClaim> = {}): MyClaim =>
  ({
    id,
    title: `Titre ${id}`,
    status: "awaiting_response",
    moved: false,
    type: null,
    case_number: null,
    target: { kind: "store", name: "Chic Store" },
    ...over,
  }) as MyClaim;

const todo = (claimId: string, deadline: string | null = "2026-10-20T12:00:00Z"): Todo =>
  ({
    kind: "dispute_turn",
    category: "dispute",
    claim_id: claimId,
    deadline,
    at: "2026-10-10T00:00:00Z",
  }) as Todo;

const draft = (id: string, title?: unknown): ClaimDraft =>
  ({
    id,
    data: title === undefined ? {} : { title },
    evidence_ids: [],
    evidence: [],
    created_at: "",
    updated_at: "2026-10-01T10:00:00Z",
  }) as ClaimDraft;

const followed = (case_number: string, name = "BestDeals TN"): FollowedDispute =>
  ({
    case_number,
    respondent: { kind: "store", name },
    public_state: "verified",
    moved: false,
    title: { text: "Montre jamais arrivée" },
  }) as unknown as FollowedDispute;

const counts = (over: Partial<ClaimCounts> = {}): ClaimCounts => ({
  to_answer: 1,
  open: 2,
  finished: 3,
  drafts: 4,
  moved_since_visit: 0,
  followed: 5,
  ...over,
});

describe("rows", () => {
  it("puts my claims first, then the ones about me, each with what waits for me", () => {
    const rows = buildRows([claim("a")], [claim("b")], [todo("b"), todo("b", null)]);
    expect(rows.map((r) => [r.claim.id, r.mine])).toEqual([
      ["a", true],
      ["b", false],
    ]);
    expect(rows[0]!.todo).toBeNull();
    expect(rows[1]!.todo?.deadline).toBe("2026-10-20T12:00:00Z");
  });

  it("filters by tab and by the title or the case number", () => {
    const rows = buildRows(
      [claim("a", { case_number: "TL-4F2K" })],
      [claim("b", { title: "Colis jamais reçu" })],
      [],
    );
    expect(filterRows(rows, "filed", "").map((r) => r.claim.id)).toEqual(["a"]);
    expect(filterRows(rows, "about", "").map((r) => r.claim.id)).toEqual(["b"]);
    expect(filterRows(rows, "all", "tl-4f").map((r) => r.claim.id)).toEqual(["a"]);
    expect(filterRows(rows, "all", "  COLIS ").map((r) => r.claim.id)).toEqual(["b"]);
    expect(filterRows(rows, "followed", "")).toEqual([]);
  });

  it("groups: waits for me, still open, finished", () => {
    const rows = buildRows(
      [
        claim("due"),
        claim("open", { status: "disputed" }),
        claim("done", { status: "resolved_by_agreement" }),
      ],
      [],
      [todo("due")],
    );
    expect(rows.map(groupOf)).toEqual(["due", "open", "done"]);
    const g = groupRows(rows);
    expect([g.due.length, g.open.length, g.done.length]).toEqual([1, 1, 1]);
  });

  it("words the status as the website", () => {
    expect(statusKey("submitted")).toBe("submitted");
    expect(statusKey("disputed")).toBe("disputed");
    expect(statusKey("resolved_by_agreement")).toBe("resolved");
    expect(statusKey("closed_by_moderation")).toBe("closed");
    expect(statusKey("unanswered")).toBe("closed");
  });

  it("counts the time left in days and hours, never below zero", () => {
    const now = Date.parse("2026-10-16T10:00:00Z");
    expect(timeLeft("2026-10-18T14:30:00Z", now)).toEqual({ d: 2, h: 4 });
    expect(timeLeft("2026-10-15T00:00:00Z", now)).toEqual({ d: 0, h: 0 });
    expect(timeLeft(null, now)).toBeNull();
    expect(timeLeft("not a date", now)).toBeNull();
  });

  it("names only a store or a company on my own claims", () => {
    expect(initialsOf("@chic.store")).toBe("CS");
    expect(initialsOf("Mode Sfax shop")).toBe("MS");
    const [mine, about] = buildRows([claim("a")], [claim("b")], []) as [Row, Row];
    expect(whoOf(mine)).toBe("Chic Store");
    expect(whoOf(about)).toBe("");
    const person = buildRows([claim("p", { target: { kind: "person", name: null } })], [], [])[0]!;
    expect(whoOf(person)).toBe("");
  });
});

describe("an unfolded row", () => {
  const entries = [
    { id: "1", role: "claimant", evidence: [{ id: "e1" }, { id: "e2" }], created_at: "" },
    { id: "2", role: "respondent", evidence: [{ id: "e3" }], created_at: "" },
    { id: "3", role: "moderator", evidence: [], created_at: "" },
    { id: "4", role: "claimant", evidence: null, created_at: "" },
  ] as unknown as Entry[];

  it("counts each side's entries and proofs", () => {
    expect(sideCounts(entries, "claimant")).toEqual({ n: 2, p: 2 });
    expect(sideCounts(entries, "respondent")).toEqual({ n: 1, p: 1 });
    expect(otherRole("claimant")).toBe("respondent");
    expect(otherRole("respondent")).toBe("claimant");
  });

  it("shows the last three events, newest first, worded from my side", () => {
    expect(lastEvents(entries).map((e) => e.id)).toEqual(["4", "3", "2"]);
    expect(eventKey("claimant", "claimant")).toBe("event.you");
    expect(eventKey("moderator", "claimant")).toBe("event.mod");
    expect(eventKey("respondent", "claimant")).toBe("event.other");
  });

  it("measures the turn's time gone and my replies", () => {
    const turn = { started_at: "2026-10-10T00:00:00Z", deadline: "2026-10-20T00:00:00Z" };
    expect(turnSpan(turn, Date.parse("2026-10-15T00:00:00Z"))).toBeCloseTo(0.5);
    expect(turnSpan(turn, Date.parse("2026-10-25T00:00:00Z"))).toBe(1);
    expect(turnSpan({ started_at: null, deadline: null }, 0)).toBeNull();
    expect(turnsUsed({ turns_used: { claimant: 2 } }, "claimant")).toBe(2);
    expect(turnsUsed({ turns_used: { claimant: 2 } }, "respondent")).toBe(0);
  });
});

describe("drafts, followed, numbers", () => {
  it("reads a draft's title", () => {
    expect(draftTitle(draft("d", "Robe"))).toBe("Robe");
    expect(draftTitle(draft("d", "  "))).toBeNull();
    expect(draftTitle(draft("d", 3))).toBeNull();
    expect(draftTitle(draft("d"))).toBeNull();
  });

  it("searches the followed disputes by case number, store or title", () => {
    const list = [followed("TL-8P3V"), followed("TL-1A7R", "Sport Ariana")];
    const title = () => "Montre jamais arrivée";
    expect(filterFollowed(list, "8p3v", title).map((d) => d.case_number)).toEqual(["TL-8P3V"]);
    expect(filterFollowed(list, "ariana", title).map((d) => d.case_number)).toEqual(["TL-1A7R"]);
    expect(filterFollowed(list, "montre", title)).toHaveLength(2);
    expect(filterFollowed(list, "", title)).toHaveLength(2);
  });

  it("reads the four numbers; the drafts follow the list once loaded", () => {
    expect(tileCount("toAnswer", counts(), null)).toBe(1);
    expect(tileCount("open", counts(), null)).toBe(2);
    expect(tileCount("finished", counts(), null)).toBe(3);
    expect(tileCount("drafts", counts(), null)).toBe(4);
    expect(tileCount("drafts", counts(), [draft("x")])).toBe(1);
    expect(tileCount("open", null, null)).toBeNull();
  });

  it("counts the tabs", () => {
    const rows = buildRows([claim("a"), claim("b")], [claim("c")], []);
    expect(tabCounts(rows, counts())).toEqual({ all: 3, filed: 2, about: 1, followed: 5 });
    expect(tabCounts(null, null)).toEqual({ all: 0, filed: 0, about: 0, followed: 0 });
  });
});

describe("the list", () => {
  const base = (over: Partial<ListInput> = {}): ListInput => ({
    rows: buildRows(
      [
        claim("due"),
        claim("open", { status: "disputed" }),
        claim("done", { status: "closed_by_moderation" }),
      ],
      [],
      [todo("due")],
    ),
    drafts: [draft("d1", "Brouillon")],
    followed: null,
    tab: "all",
    q: "",
    filter: "all",
    doneOpen: false,
    followedTitle: () => "",
    ...over,
  });
  const kinds = (items: ReturnType<typeof buildItems>) =>
    items.map((i) =>
      i.kind === "head"
        ? `head:${i.group}`
        : i.kind === "claim"
          ? `claim:${i.row.claim.id}`
          : i.kind,
    );

  it("shows the groups in order, folds Terminés, then the drafts", () => {
    expect(kinds(buildItems(base()))).toEqual([
      "head:due",
      "claim:due",
      "head:open",
      "claim:open",
      "head:done",
      "head:drafts",
      "draft",
    ]);
    expect(kinds(buildItems(base({ doneOpen: true })))).toContain("claim:done");
  });

  it("narrows to one group from a tile; Terminés is unfolded there", () => {
    expect(kinds(buildItems(base({ filter: "done" })))).toEqual(["head:done", "claim:done"]);
    expect(kinds(buildItems(base({ filter: "drafts" })))).toEqual(["head:drafts", "draft"]);
    expect(kinds(buildItems(base({ filter: "due", rows: [] })))).toEqual(["empty"]);
  });

  it("says when there is nothing at all, or nothing for this choice", () => {
    const none = buildItems(base({ rows: [], drafts: [] }));
    expect(none).toEqual([{ kind: "empty", key: "empty", reason: "none" }]);
    const filtered = buildItems(base({ filter: "open", q: "zzz" }));
    expect(filtered).toEqual([{ kind: "empty", key: "empty", reason: "filter" }]);
  });

  it("waits while loading, and lists Suivis on its own", () => {
    expect(kinds(buildItems(base({ rows: null })))).toEqual(["loading"]);
    expect(kinds(buildItems(base({ tab: "followed" })))).toEqual(["loading"]);
    expect(buildItems(base({ tab: "followed", followed: [] }))[0]).toMatchObject({
      kind: "empty",
      reason: "followed",
    });
    expect(
      buildItems(base({ tab: "followed", followed: [followed("TL-1")], q: "nope" }))[0],
    ).toMatchObject({
      kind: "empty",
      reason: "filter",
    });
    expect(kinds(buildItems(base({ tab: "followed", followed: [followed("TL-1")] })))).toEqual([
      "followed",
    ]);
  });

  it("unfolds the first row that waits for me until the reader chooses", () => {
    const items = buildItems(base());
    expect(unfoldedId(null, items)).toBe("due");
    expect(unfoldedId("open", items)).toBe("open");
    expect(unfoldedId("none", items)).toBeNull();
    expect(unfoldedId(null, buildItems(base({ filter: "open" })))).toBeNull();
  });
});
