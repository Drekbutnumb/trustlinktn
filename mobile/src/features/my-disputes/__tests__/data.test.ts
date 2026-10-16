import { describe, expect, it } from "@jest/globals";

import {
  buildItems,
  buildRows,
  draftView,
  eventKey,
  filterFollowed,
  filterRows,
  followedKey,
  groupOf,
  groupRows,
  initialsOf,
  isUnread,
  lastEvents,
  minPhotosOf,
  nextStepOf,
  nextWords,
  otherRole,
  sideCounts,
  statusKey,
  tabCounts,
  tileCount,
  tileSub,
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

const draft = (id: string, data: Record<string, unknown> = {}, images = 0): ClaimDraft =>
  ({
    id,
    data,
    evidence_ids: [],
    evidence: Array.from({ length: images }, (_, i) => ({ id: `e${i}`, mime: "image/png" })),
    created_at: "",
    updated_at: "2026-10-01T10:00:00Z",
  }) as unknown as ClaimDraft;

const followed = (case_number: string, name = "BestDeals TN"): FollowedDispute =>
  ({
    case_number,
    respondent: { kind: "store", name },
    public_state: "verified",
    moved: false,
    title: { text: "Montre jamais arrivée" },
  }) as unknown as FollowedDispute;

const counts = (over: Partial<ClaimCounts> = {}): ClaimCounts =>
  ({
    to_answer: 1,
    open: 2,
    finished: 3,
    drafts: 4,
    moved_since_visit: 0,
    followed: 5,
    filed_today: 0,
    claims_per_user_per_day: 5,
    limit_resets_in_seconds: null,
    ...over,
  }) as ClaimCounts;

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

  it("filters by tab and by the store's name, the title or the case number", () => {
    const rows = buildRows(
      [claim("a", { case_number: "TL-4F2K" })],
      [claim("b", { title: "Colis jamais reçu", target: { kind: "store", name: "Mode Sfax" } })],
      [],
    );
    expect(filterRows(rows, "filed", "").map((r) => r.claim.id)).toEqual(["a"]);
    expect(filterRows(rows, "about", "").map((r) => r.claim.id)).toEqual(["b"]);
    expect(filterRows(rows, "all", "tl-4f").map((r) => r.claim.id)).toEqual(["a"]);
    expect(filterRows(rows, "all", "  COLIS ").map((r) => r.claim.id)).toEqual(["b"]);
    // the store's name on my own claims only (a claim about me never names its filer)
    expect(filterRows(rows, "all", "chic").map((r) => r.claim.id)).toEqual(["a"]);
    expect(filterRows(rows, "all", "sfax")).toEqual([]);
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

  it("drops the moved dot once opened here or all marked as seen", () => {
    const seen = new Set(["a", followedKey("TL-1")]);
    expect(isUnread(true, "b", seen, false)).toBe(true);
    expect(isUnread(true, "a", seen, false)).toBe(false);
    expect(isUnread(true, followedKey("TL-1"), seen, false)).toBe(false);
    expect(isUnread(true, "b", seen, true)).toBe(false);
    expect(isUnread(false, "b", seen, false)).toBe(false);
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

  const turn = (over: Record<string, unknown> = {}) => ({
    state: "open",
    holder: null,
    deadline: null,
    can_write: false,
    late_reply: false,
    ...over,
  });

  it("says what comes next with its words, button and look", () => {
    const reply = nextWords(
      nextStepOf({
        status: "disputed",
        viewer_role: "claimant",
        turn: turn({ can_write: true, deadline: "2026-10-20T00:00:00Z" }),
      }),
    );
    expect(reply).toMatchObject({
      kicker: "yourTurn",
      text: "replyBefore",
      cta: "reply",
      tone: "redText",
      icon: "clock",
    });
    const answer = nextWords(
      nextStepOf({
        status: "awaiting_response",
        viewer_role: "respondent",
        turn: turn({ can_write: true }),
      }),
    );
    expect(answer).toMatchObject({ text: "next.yourAnswerOpen", cta: "cta.answer" });
    const deal = nextStepOf({
      status: "disputed",
      viewer_role: "claimant",
      open_resolution: { proposed_role: "respondent", outcome: "refunded", can_answer: true },
      turn: turn(),
    });
    expect(deal.deal).toBe(true);
    expect(nextWords(deal)).toMatchObject({ icon: "deal", cta: null, kicker: "yourTurn" });
    const decided = nextWords(
      nextStepOf({
        status: "closed_by_moderation",
        viewer_role: "claimant",
        outcome: "refunded",
        turn: turn(),
      }),
    );
    expect(decided).toMatchObject({
      kicker: "next.k.ending",
      text: "next.decided",
      tone: "stepBlue",
      icon: "scale",
    });
    const resolved = nextWords(
      nextStepOf({ status: "resolved_by_agreement", viewer_role: "claimant", turn: turn() }),
    );
    expect(resolved).toMatchObject({ tone: "green", icon: "check" });
    const review = nextWords(
      nextStepOf({ status: "submitted", viewer_role: "claimant", turn: turn() }),
    );
    expect(review).toMatchObject({ kicker: "next.k.waiting", tone: "muted", icon: "scale" });
  });
});

describe("drafts, followed, numbers", () => {
  const today = "2026-10-16";

  it("reads a draft: its title, the store it names, never a number", () => {
    expect(draftView(draft("d", { title: "Robe" }), 1, today)).toMatchObject({
      title: "Robe",
      named: "",
    });
    expect(draftView(draft("d", { title: "  " }), 1, today).title).toBeNull();
    expect(draftView(draft("d", { title: 3 }), 1, today).title).toBeNull();
    const store = draftView(draft("d", { about: "store", targetInput: " @chic.store " }), 1, today);
    expect(store).toMatchObject({ title: null, named: "@chic.store", about: "store" });
    const number = draftView(
      draft("d", { about: "number", targetInput: "+216 22 123 456" }),
      1,
      today,
    );
    expect(number).toMatchObject({ named: "", about: "number" });
  });

  it("lists what a draft still misses (CE QUI MANQUE ENCORE)", () => {
    const empty = draftView(draft("d"), 1, today);
    expect(empty.checks.map((c) => [c.key, c.ok])).toEqual([
      ["target", false],
      ["story", false],
      ["date", false],
      ["photo", false],
    ]);
    expect(empty.done).toBe(0);
    const full = draftView(
      draft(
        "d",
        {
          targetInput: "@chic.store",
          title: "Robe jamais livrée",
          text: "J'ai payé à la livraison et le colis était vide, voici les captures.",
          incidentDate: "2026-10-10",
        },
        2,
      ),
      2,
      today,
    );
    expect(full.done).toBe(4);
    // a date after today does not count, and the photos follow claim_min_photos
    const later = draftView(draft("d", { incidentDate: "2026-12-01" }, 1), 2, today);
    expect(later.checks.find((c) => c.key === "date")?.ok).toBe(false);
    expect(later.checks.find((c) => c.key === "photo")?.ok).toBe(false);
  });

  it("reads claim_min_photos, at least one", () => {
    expect(minPhotosOf({ claim_min_photos: 2 })).toBe(2);
    expect(minPhotosOf({ claim_min_photos: 0 })).toBe(1);
    expect(minPhotosOf(undefined)).toBe(1);
  });

  it("searches the followed disputes by case number, store or title", () => {
    const list = [followed("TL-8P3V"), followed("TL-1A7R", "Sport Ariana")];
    const title = () => "Montre jamais arrivée";
    expect(filterFollowed(list, "8p3v", title).map((d) => d.case_number)).toEqual(["TL-8P3V"]);
    expect(filterFollowed(list, "ariana", title).map((d) => d.case_number)).toEqual(["TL-1A7R"]);
    expect(filterFollowed(list, "montre", title)).toHaveLength(2);
    expect(filterFollowed(list, "", title)).toHaveLength(2);
  });

  it("reads the four numbers; the drafts tile reads the counts first", () => {
    expect(tileCount("to_answer", counts(), null)).toBe(1);
    expect(tileCount("open", counts(), null)).toBe(2);
    expect(tileCount("finished", counts(), null)).toBe(3);
    expect(tileCount("drafts", counts(), [draft("x")])).toBe(4);
    expect(tileCount("drafts", null, [draft("x")])).toBe(1);
    expect(tileCount("open", null, null)).toBeNull();
  });

  it("never puts a 0 next to words that say there is something", () => {
    expect(tileSub(0)).toBe("zero");
    expect(tileSub(2)).toBe("sub");
    expect(tileSub(null)).toBe("sub");
  });

  it("counts the tabs, unknown while loading", () => {
    const rows = buildRows([claim("a"), claim("b")], [claim("c")], []);
    expect(tabCounts(rows, counts(), null)).toEqual({ all: 3, filed: 2, about: 1, followed: 5 });
    expect(tabCounts(null, null, null)).toEqual({
      all: null,
      filed: null,
      about: null,
      followed: null,
    });
    expect(tabCounts(null, null, [followed("TL-1")]).followed).toBe(1);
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
    drafts: [draft("d1", { title: "Brouillon" })],
    followed: null,
    followedMore: false,
    counts: counts(),
    tab: "all",
    q: "",
    filter: "all",
    doneOpen: false,
    store: false,
    followedTitle: () => "",
    ...over,
  });
  const kinds = (items: ReturnType<typeof buildItems>) =>
    items.map((i) =>
      i.kind === "head"
        ? `head:${i.group}`
        : i.kind === "claim"
          ? `claim:${i.row.claim.id}`
          : i.kind === "empty"
            ? `empty:${i.which}`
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

  it("shows the drafts only on Tout, without a search", () => {
    expect(kinds(buildItems(base({ tab: "filed" })))).not.toContain("draft");
    expect(kinds(buildItems(base({ q: "titre" })))).not.toContain("draft");
  });

  it("narrows to one group from a tile; Terminés is unfolded there", () => {
    expect(kinds(buildItems(base({ filter: "done" })))).toEqual(["head:done", "claim:done"]);
    expect(kinds(buildItems(base({ filter: "drafts" })))).toEqual(["head:drafts", "draft"]);
    expect(kinds(buildItems(base({ filter: "drafts", drafts: [] })))).toEqual(["empty:drafts"]);
  });

  it("says why it is empty, each case in its own words", () => {
    const nothing = base({ rows: [], drafts: [], counts: counts({ followed: 0 }) });
    expect(kinds(buildItems(nothing))).toEqual(["empty:newAccount"]);
    expect(kinds(buildItems(base({ q: "zzz" })))).toEqual(["empty:query"]);
    const onlyMine = base({ rows: buildRows([claim("a")], [], []), drafts: [] });
    expect(kinds(buildItems({ ...onlyMine, tab: "about" }))).toEqual(["empty:about"]);
    expect(kinds(buildItems({ ...onlyMine, tab: "about", store: true }))).toEqual([
      "empty:aboutStore",
    ]);
    const onlyAbout = base({ rows: buildRows([], [claim("b")], []), drafts: [] });
    expect(kinds(buildItems({ ...onlyAbout, tab: "filed" }))).toEqual(["empty:filed"]);
    expect(kinds(buildItems({ ...onlyAbout, filter: "due" }))).toEqual(["empty:due"]);
    expect(kinds(buildItems({ ...onlyAbout, filter: "done" }))).toEqual(["empty:other"]);
  });

  it("waits while loading, and lists Suivis on its own with Voir plus", () => {
    expect(kinds(buildItems(base({ rows: null })))).toEqual(["loading"]);
    expect(kinds(buildItems(base({ tab: "followed" })))).toEqual(["loading"]);
    expect(kinds(buildItems(base({ tab: "followed", followed: [] })))).toEqual(["empty:followed"]);
    expect(
      kinds(buildItems(base({ tab: "followed", followed: [followed("TL-1")], q: "nope" }))),
    ).toEqual(["empty:query"]);
    expect(kinds(buildItems(base({ tab: "followed", followed: [followed("TL-1")] })))).toEqual([
      "followed",
    ]);
    const more = base({ tab: "followed", followed: [followed("TL-1")], followedMore: true });
    expect(kinds(buildItems(more))).toEqual(["followed", "more"]);
    // a search reads the page on screen only
    expect(kinds(buildItems({ ...more, q: "TL" }))).toEqual(["followed"]);
  });

  it("unfolds the first row that waits for me until the reader chooses", () => {
    const items = buildItems(base());
    expect(unfoldedId(null, items)).toBe("due");
    expect(unfoldedId("open", items)).toBe("open");
    expect(unfoldedId("none", items)).toBeNull();
    expect(unfoldedId(null, buildItems(base({ filter: "open" })))).toBeNull();
  });
});
