import { describe, expect, it } from "vitest";

import type { Edge, Member } from "../api";
import {
  edgeColor,
  GRAPH_BOX,
  graphOf,
  layout,
  MINI_BOX,
  nodeShape,
  reasonsShown,
  shortLabel,
} from "../graph";

const member = (id: string, type = "phone"): Member => ({
  id,
  type,
  display: `•••${id}`,
  value: null,
  first_source: "evidence",
  created_at: "2026-10-16T08:00:00Z",
  cluster_id: "k1",
  cluster_size: 3,
  page: null,
  store: null,
  account: null,
});

const edge = (id: string, a: string, b: string, status: Edge["status"] = "active"): Edge => ({
  id,
  a,
  b,
  reason: "parcel_label",
  status,
  weight: 1,
  source_type: "evidence",
  source_id: null,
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
});

const dist = (p: { x: number; y: number }, q: { x: number; y: number }) =>
  Math.hypot(p.x - q.x, p.y - q.y);

describe("graphOf", () => {
  const cluster = {
    members: [member("p", "phone"), member("s", "profile"), member("w", "payment_handle")],
    neighbours: [member("n", "profile")],
    edges: [
      edge("e1", "p", "s"),
      edge("e2", "s", "w", "suggested"),
      edge("e3", "p", "n", "removed"),
      edge("e4", "s", "n", "suggested"),
    ],
  };

  it("draws members first, profiles before numbers, and leaves removed links to the list", () => {
    const g = graphOf(cluster);
    expect(g.nodes.map((n) => [n.member.id, n.inside])).toEqual([
      ["s", true],
      ["p", true],
      ["w", true],
      ["n", false],
    ]);
    expect(g.edges.map((e) => e.id)).toEqual(["e1", "e2", "e4"]);
    expect(graphOf(cluster, { removed: true }).edges).toHaveLength(4);
    expect(g.hidden).toBe(0);
  });

  it("caps the nodes and drops links to the ones left out", () => {
    const g = graphOf(cluster, { maxNodes: 2 });
    expect(g.nodes).toHaveLength(2);
    expect(g.total).toBe(4);
    expect(g.hidden).toBe(2);
    expect(g.edges.map((e) => e.id)).toEqual(["e1"]);
  });
});

describe("layout", () => {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const links = [
    { a: "a", b: "b" },
    { a: "b", b: "c" },
    { a: "a", b: "c" },
    { a: "d", b: "e" },
  ];

  it("is the same every time and stays inside the box", () => {
    const one = layout(ids, links);
    const two = layout(ids, links);
    expect([...one.entries()]).toEqual([...two.entries()]);
    for (const p of one.values()) {
      expect(p.x).toBeGreaterThanOrEqual(GRAPH_BOX.pad);
      expect(p.x).toBeLessThanOrEqual(GRAPH_BOX.width - GRAPH_BOX.pad);
      expect(p.y).toBeGreaterThanOrEqual(GRAPH_BOX.pad);
      expect(p.y).toBeLessThanOrEqual(GRAPH_BOX.height - GRAPH_BOX.pad);
    }
  });

  it("pulls linked nodes together and keeps nodes apart", () => {
    const p = layout(ids, links);
    expect(dist(p.get("d")!, p.get("e")!)).toBeLessThan(dist(p.get("d")!, p.get("a")!));
    const all = [...p.values()];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) expect(dist(all[i], all[j])).toBeGreaterThan(20);
  });

  it("puts a lone node in the middle and handles the small box", () => {
    expect(layout(["x"], [], MINI_BOX).get("x")).toEqual({
      x: MINI_BOX.width / 2,
      y: MINI_BOX.height / 2,
    });
    expect(layout([], []).size).toBe(0);
  });
});

describe("looks", () => {
  it("gives each type a shape and each reason a token colour", () => {
    expect(nodeShape("phone")).toBe("circle");
    expect(nodeShape("profile")).toBe("square");
    expect(nodeShape("payment_handle")).toBe("diamond");
    expect(nodeShape("unknown")).toBe("circle");
    expect(edgeColor("parcel_label")).toMatch(/^var\(--/);
    expect(edgeColor("not_a_reason")).toBe("var(--muted)");
    expect(reasonsShown([{ reason: "b" }, { reason: "a" }, { reason: "b" }])).toEqual(["a", "b"]);
    expect(shortLabel("abcdefghijklmnopqrstuvwxyz", 10)).toBe("abcdefghi…");
  });
});
