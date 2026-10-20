import { describe, expect, it } from "vitest";

import type { Edge, Member, Suggestion } from "../api";
import {
  edgeGroups,
  groupHref,
  groupsChange,
  known,
  leavesGroup,
  linkValueOk,
  memberIcon,
  membersById,
  memberTitle,
  memberValue,
  otherEnd,
  partOf,
  READY_REASONS,
  DECISIONS,
  reasonCounts,
  searchable,
  SUGGESTION_DECISIONS,
} from "../data";

const member = (over: Partial<Member> = {}): Member => ({
  id: "m1",
  type: "phone",
  display: "+216 •••••733",
  value: null,
  first_source: "evidence",
  created_at: "2026-10-16T08:00:00Z",
  cluster_id: "c1",
  cluster_size: 1,
  page: null,
  store: null,
  account: null,
  ...over,
});

const edge = (over: Partial<Edge> = {}): Edge => ({
  id: "e1",
  a: "m1",
  b: "m2",
  reason: "found_in_evidence",
  status: "suggested",
  weight: 0.5,
  source_type: "evidence",
  source_id: "ev1",
  claim_id: null,
  created_at: "2026-10-16T08:00:00Z",
  created_by: null,
  confirmed_at: null,
  confirmed_by: null,
  confirm_reason: null,
  removed_at: null,
  removed_by: null,
  removed_reason: null,
  removed_from: null,
  ...over,
});

describe("parts and decisions", () => {
  it("opens the suggestions unless the address names the groups", () => {
    expect(partOf(null)).toBe("suggestions");
    expect(partOf("groups")).toBe("groups");
    expect(partOf("nope")).toBe("suggestions");
  });
  it("gives every decision ready reasons and one key per suggestion decision", () => {
    for (const d of DECISIONS) expect(READY_REASONS[d].length).toBeGreaterThan(0);
    const keys = SUGGESTION_DECISIONS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(SUGGESTION_DECISIONS.filter((d) => d.tone === "primary").map((d) => d.id)).toEqual([
      "confirm",
    ]);
  });
  it("knows a code or says it does not", () => {
    expect(known(["a", "b"] as const, "a")).toBe("a");
    expect(known(["a", "b"] as const, "z")).toBeNull();
    expect(known(["a"] as const, null)).toBeNull();
  });
});

describe("what names an identifier", () => {
  it("names a renamed page by the handle the identifier was recorded with", () => {
    const page = { platform: "tiktok", handle: "bestdeals.tn.demo", url: "x" };
    expect(memberTitle(member({ display: "tiktok: @bestdeals.demo", page }))).toBe(
      "@bestdeals.demo",
    );
    expect(memberTitle(member({ display: "tiktok: @bestdeals.tn.demo", page }))).toBe(
      "@bestdeals.tn.demo",
    );
  });

  it("prefers the store's name, then the page's handle, then the masked hint", () => {
    expect(memberTitle(member())).toBe("+216 •••••733");
    expect(
      memberTitle(member({ page: { platform: "instagram", handle: "lina.demo", url: "x" } })),
    ).toBe("@lina.demo");
    expect(
      memberTitle(
        member({
          page: { platform: "instagram", handle: "lina.demo", url: "x" },
          store: {
            profile_id: "p",
            name: "Bijoux Lina",
            slug: null,
            verification_kind: null,
            owner: null,
          },
        }),
      ),
    ).toBe("Bijoux Lina");
  });
  it("shows the clear value only where the API sent it", () => {
    expect(memberValue(member())).toBe("+216 •••••733");
    expect(memberValue(member({ value: "+21658730412" }))).toBe("+21658730412");
  });
  it("has an icon for every type, a tag for a new one", () => {
    expect(memberIcon("phone")).toBe("phone");
    expect(memberIcon("profile")).toBe("storefront");
    expect(memberIcon("something_new")).toBe("tag");
  });
});

describe("a group's links", () => {
  const live = edge({ id: "e1", status: "active" });
  const waiting = edge({ id: "e2", status: "suggested", b: "far" });
  const removed = edge({ id: "e3", status: "removed", removed_from: "suggested" });

  it("splits them into live, waiting and removed", () => {
    const g = edgeGroups([live, waiting, removed]);
    expect(g.live.map((e) => e.id)).toEqual(["e1"]);
    expect(g.waiting.map((e) => e.id)).toEqual(["e2"]);
    expect(g.removed.map((e) => e.id)).toEqual(["e3"]);
  });
  it("finds the far end and whether a link leaves the group", () => {
    expect(otherEnd(live, "m1")).toBe("m2");
    expect(otherEnd(live, "m2")).toBe("m1");
    const inside = new Set(["m1", "m2"]);
    expect(leavesGroup(live, inside)).toBe(false);
    expect(leavesGroup(waiting, inside)).toBe(true);
  });
  it("knows members and far ends by id (a member wins)", () => {
    const map = membersById({
      members: [member({ id: "m1", cluster_size: 2 })],
      neighbours: [member({ id: "m1", cluster_size: 9 }), member({ id: "far" })],
    });
    expect(map.get("m1")?.cluster_size).toBe(2);
    expect(map.has("far")).toBe(true);
  });
  it("counts the groups a history row saw before and after", () => {
    expect(
      groupsChange({ before: { clusters: { a: [], b: [] } }, after: { clusters: { a: [] } } }),
    ).toEqual({ before: 2, after: 1 });
    expect(groupsChange({ before: {}, after: {} })).toEqual({ before: 0, after: 0 });
  });
});

describe("the queue and the forms", () => {
  it("counts the waiting suggestions by reason, the most frequent first", () => {
    const s = (reason: string, id: string) =>
      ({ edge: edge({ id, reason }), a: member(), b: member(), same_group: false }) as Suggestion;
    expect(
      reasonCounts([
        s("phash_match", "1"),
        s("found_in_evidence", "2"),
        s("found_in_evidence", "3"),
      ]),
    ).toEqual([
      { reason: "found_in_evidence", n: 2 },
      { reason: "phash_match", n: 1 },
    ]);
  });
  it("asks only for a real search and a plausible value to link", () => {
    expect(searchable(" ")).toBe(false);
    expect(searchable("a")).toBe(false);
    expect(searchable("@lina")).toBe(true);
    expect(linkValueOk("phone", "+216 58 730 412")).toBe(true);
    expect(linkValueOk("phone", "12345")).toBe(false);
    expect(linkValueOk("phone", "instagram.com/x")).toBe(false);
    expect(linkValueOk("profile", "instagram.com/lina.demo")).toBe(true);
    expect(linkValueOk("profile", "lina")).toBe(false);
  });
  it("opens a group by its page address", () => {
    expect(groupHref("c 1")).toBe("/moderation/identity?part=groups&cluster=c%201");
  });
});
