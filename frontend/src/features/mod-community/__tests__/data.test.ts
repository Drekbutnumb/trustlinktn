import { describe, expect, it } from "vitest";

import {
  ageLevel,
  aiFlags,
  categoriesOf,
  checkedText,
  cleanNickname,
  CONTENT_DECISIONS,
  CONTENT_READY,
  communityFilter,
  decisionsFor,
  itemKey,
  mainReasonCode,
  markText,
  matches,
  moveKey,
  nextAfter,
  openReports,
  parseItemKey,
  partOf,
  PROPOSAL_DECISIONS,
  PROPOSAL_READY,
  shortId,
  shownState,
  similarCommunities,
  sliceSegments,
  slugify,
  spanMark,
  splitAnimateurs,
  takenOver,
  type ModItem,
} from "../data";

const ID = "01a1146f-a7d5-7b84-a973-39b72687adf8";

function report(status: string, reason = "spam") {
  return {
    id: `${status}-${reason}-${Math.random()}`,
    source: "user",
    reason,
    note: null,
    status,
    created_at: "2026-10-07T03:00:00Z",
    decided_at: null,
    decision_note: null,
  };
}

function item(over: Partial<ModItem> = {}): ModItem {
  return {
    target_type: "comment",
    target_id: ID,
    post_id: ID,
    community: { id: ID, slug: "fashion", name: "Mode", icon: null },
    status: "visible",
    auto_hidden: false,
    hidden_by: null,
    content: {
      kind: "comment",
      title: "Post title",
      body: "Call 20 000 000",
      media: [],
      mentions: [],
      ai_facts: null,
      created_at: "2026-10-06T00:00:00Z",
      edited_at: null,
      removal_reason: null,
    },
    author: null,
    reasons: [{ code: "spam", label: "Spam", count: 1 }],
    report_count: 1,
    ai_flagged: false,
    reports: [report("open")],
    first_reported_at: "2026-10-07T03:00:00Z",
    last_reported_at: "2026-10-07T03:00:00Z",
    decided_at: null,
    can_decide: true,
    cannot_decide_reason: null,
    ...over,
  } as ModItem;
}

const ids = (defs: readonly { id: string }[]) => defs.map((d) => d.id);

describe("parts and keys", () => {
  it("falls back to the content part", () => {
    expect(partOf("proposals")).toBe("proposals");
    expect(partOf("nope")).toBe("content");
    expect(partOf(null)).toBe("content");
  });

  it("round-trips an item key and refuses broken ones", () => {
    const key = itemKey({ target_type: "post", target_id: ID });
    expect(key).toBe(`post:${ID}`);
    expect(parseItemKey(key)).toEqual({ type: "post", id: ID });
    expect(parseItemKey(`product:${ID}`)).toBeNull();
    expect(parseItemKey("post:nope")).toBeNull();
    expect(parseItemKey(null)).toBeNull();
  });

  it("every decision has a distinct key and its ready reasons", () => {
    for (const list of [CONTENT_DECISIONS, PROPOSAL_DECISIONS]) {
      const keys = list.map((d) => d.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.some((k) => k === "j" || k === "k")).toBe(false);
    }
    for (const d of CONTENT_DECISIONS) expect(CONTENT_READY[d.id].length).toBeGreaterThan(0);
    for (const d of PROPOSAL_DECISIONS) expect(PROPOSAL_READY[d.id].length).toBeGreaterThan(0);
  });
});

describe("decisions on reported content", () => {
  it("a visible content with open reports: keep, hide, remove", () => {
    expect(ids(decisionsFor(item()))).toEqual(["dismiss", "hide", "remove"]);
  });

  it("hidden by an animateur: a moderator can confirm the hide, restore or remove it", () => {
    expect(ids(decisionsFor(item({ status: "hidden", hidden_by: "animateur" })))).toEqual([
      "dismiss",
      "hide",
      "remove",
      "restore",
    ]);
  });

  it("removed, reports closed: only restore", () => {
    expect(ids(decisionsFor(item({ status: "removed", reports: [report("actioned")] })))).toEqual([
      "restore",
    ]);
  });

  it("deleted by its author: never restored, a moderator's removal takes it over", () => {
    const deleted = item({ status: "removed", removed_by: "author", author_deleted: true });
    expect(ids(decisionsFor(deleted))).toEqual(["dismiss", "remove"]);
    expect(shownState(deleted)).toBe("author_deleted");
    expect(takenOver(deleted)).toBe(false);
    const taken = item({
      status: "removed",
      removed_by: "moderator",
      author_deleted: true,
      reports: [report("actioned")],
    });
    expect(ids(decisionsFor(taken))).toEqual([]);
    expect(shownState(taken)).toBe("removed");
    expect(takenOver(taken)).toBe(true);
    const moderated = item({ status: "removed", removed_by: "moderator", author_deleted: false });
    expect(shownState(moderated)).toBe("removed");
    expect(takenOver(moderated)).toBe(false);
    expect(shownState(item())).toBe("visible");
  });

  it("own content: nothing", () => {
    expect(decisionsFor(item({ can_decide: false }))).toEqual([]);
  });

  it("the reason told is the most reported open one", () => {
    const it2 = item({
      reports: [
        report("open", "spam"),
        report("open", "offensive"),
        report("open", "offensive"),
        report("actioned", "other"),
      ],
    });
    expect(openReports(it2)).toBe(3);
    expect(mainReasonCode(it2)).toBe("offensive");
    expect(mainReasonCode(item({ reports: [] }))).toBe("spam");
  });
});

describe("the list", () => {
  const keys = ["a", "b", "c"];
  it("J / K stay inside the list", () => {
    expect(moveKey(keys, null, 1)).toBe("a");
    expect(moveKey(keys, null, -1)).toBe("c");
    expect(moveKey(keys, "a", 1)).toBe("b");
    expect(moveKey(keys, "c", 1)).toBe("c");
    expect(moveKey(keys, "a", -1)).toBe("a");
    expect(moveKey([], "a", 1)).toBeNull();
  });

  it("after a decision the next case opens, else the one before", () => {
    expect(nextAfter(keys, "b")).toBe("c");
    expect(nextAfter(keys, "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(keys, "zz")).toBe("a");
  });

  it("ages turn amber then red", () => {
    const now = Date.parse("2026-10-07T12:00:00Z");
    const limits = { warn: 12, red: 48 };
    expect(ageLevel("2026-10-07T06:00:00Z", now, limits)).toBe("ok");
    expect(ageLevel("2026-10-06T20:00:00Z", now, limits)).toBe("warn");
    expect(ageLevel("2026-10-04T12:00:00Z", now, limits)).toBe("red");
    expect(ageLevel(null, now, limits)).toBe("ok");
  });

  it("short ids and the local search", () => {
    expect(shortId(ID)).toBe("2687adf8"); // the random tail, not the time head
    expect(matches("mode", "Mode", null)).toBe(true);
    expect(matches("  ", "x")).toBe(true);
    expect(matches("zz", "Mode", undefined)).toBe(false);
  });
});

describe("what the check found", () => {
  it("marks the check's spans and every label word", () => {
    const text = "Appelez 20 000 000, vendeur menteur et MENTEUR";
    const segs = markText(text, [{ start: 8, end: 18 }], "phone", ["menteur"]);
    expect(segs.filter((s) => s.mark).map((s) => [s.text, s.mark])).toEqual([
      ["20 000 000", "phone"],
      ["menteur", "word"],
      ["MENTEUR", "word"],
    ]);
    expect(segs.map((s) => s.text).join("")).toBe(text);
  });

  it("the spans are words when the check stopped on a label", () => {
    expect(spanMark({ blocked_code: "phone_number_not_allowed" })).toBe("phone");
    expect(spanMark({ blocked_code: "accusation_not_allowed" })).toBe("word");
    expect(spanMark(null)).toBe("word");
  });

  it("splits one checked post text into its title and body", () => {
    const post = item({
      target_type: "post",
      content: { ...item().content, title: "Titre", body: "Corps 20 000 000" },
    });
    const { text, titleEnd } = checkedText(post);
    expect(text).toBe("Titre\nCorps 20 000 000");
    const segs = markText(text, [{ start: 12, end: 22 }], "phone", []);
    expect(
      sliceSegments(segs, 0, titleEnd)
        .map((s) => s.text)
        .join(""),
    ).toBe("Titre");
    const body = sliceSegments(segs, titleEnd + 1, text.length);
    expect(body.map((s) => s.text).join("")).toBe("Corps 20 000 000");
    expect(body.find((s) => s.mark)?.text).toBe("20 000 000");
    expect(checkedText(item()).text).toBe("Call 20 000 000");
  });

  it("reads the AI flags and the photos they cite", () => {
    const flags = aiFlags({
      flags: [
        {
          code: "photo_seen_elsewhere",
          model: "photo_flag@v1",
          matches: [
            {
              media_id: "m1",
              fact: "registered_original_of",
              platform: "instagram",
              handle: "chic",
              url: "https://x",
            },
          ],
        },
        { nope: true },
      ],
    });
    expect(flags).toHaveLength(1);
    expect(flags[0]!.matches[0]).toMatchObject({
      mediaId: "m1",
      platform: "instagram",
      firstSeen: null,
    });
    expect(aiFlags(null)).toEqual([]);
  });
});

describe("proposals and communities", () => {
  const communities = [
    { name: "Mode", slug: "fashion", category: "shopping", archived: false },
    { name: "Livraison", slug: "delivery", category: "delivery", archived: false },
    { name: "Beauté", slug: "beauty", category: "shopping", archived: true },
  ];

  it("makes a slug like the API", () => {
    expect(slugify("Électronique & Téléphones")).toBe("electronique-telephones");
    expect(slugify("  Mode  ")).toBe("mode");
    expect(slugify("أثاث")).toBe("");
  });

  it("finds communities with a close name", () => {
    expect(similarCommunities("Mode enfants", communities).map((c) => c.slug)).toEqual(["fashion"]);
    expect(similarCommunities("Beaute naturelle", communities).map((c) => c.slug)).toEqual([
      "beauty",
    ]);
    expect(similarCommunities("Jeux", communities)).toEqual([]);
  });

  it("lists the categories in use once", () => {
    expect(categoriesOf(communities)).toEqual(["shopping", "delivery"]);
  });

  it("filters open and archived communities", () => {
    expect(communities.filter((c) => communityFilter(c, "archived")).map((c) => c.slug)).toEqual([
      "beauty",
    ]);
    expect(communities.filter((c) => communityFilter(c, "active"))).toHaveLength(2);
    expect(communities.filter((c) => communityFilter(c, "all"))).toHaveLength(3);
  });

  it("splits current animateurs from the history", () => {
    const { current, past } = splitAnimateurs([
      {
        user_id: "1",
        nickname: "a",
        named_at: "2026-01-01T00:00:00Z",
        removed_at: "2026-02-01T00:00:00Z",
      },
      { user_id: "2", nickname: "b", named_at: "2026-03-01T00:00:00Z", removed_at: null },
      { user_id: "3", nickname: "c", named_at: "2026-04-01T00:00:00Z", removed_at: null },
    ]);
    expect(current.map((r) => r.nickname)).toEqual(["c", "b"]);
    expect(past.map((r) => r.nickname)).toEqual(["a"]);
  });

  it("cleans a nickname", () => {
    expect(cleanNickname("  @@sana.team ")).toBe("sana.team");
  });
});
