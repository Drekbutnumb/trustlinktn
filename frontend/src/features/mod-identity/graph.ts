import type { Cluster, Edge, Member } from "./api";

export interface GraphBox {
  width: number;
  height: number;
  pad: number;
}

export const GRAPH_BOX: GraphBox = { width: 640, height: 400, pad: 44 };
export const MINI_BOX: GraphBox = { width: 360, height: 220, pad: 28 };
export const GRAPH_MAX_NODES = 36;
export const MINI_MAX_NODES = 14;
export const NODE_R = 16;

export const NODE_SHAPE: Record<string, "circle" | "square" | "diamond"> = {
  phone: "circle",
  profile: "square",
  payment_handle: "diamond",
  rib: "diamond",
  image_hash: "square",
};

export function nodeShape(type: string): "circle" | "square" | "diamond" {
  return NODE_SHAPE[type] ?? "circle";
}

export const EDGE_COLOR: Record<string, string> = {
  parcel_label: "var(--step-amber)",
  same_claim: "var(--step-blue)",
  found_in_evidence: "var(--seller)",
  payment_handle_phone: "var(--tint-ocean-ink)",
  phash_match: "var(--tint-prune-ink)",
  same_listing: "var(--buyer)",
  owner_linked: "var(--green)",
  business_phone: "var(--green)",
  same_account: "var(--step-mint)",
  moderator_link: "var(--text-soft)",
  link_resolved: "var(--tint-olive-ink)",
  found_by_agent: "var(--tint-olive-ink)",
  name_similarity: "var(--muted)",
};

export function edgeColor(reason: string): string {
  return EDGE_COLOR[reason] ?? "var(--muted)";
}

export const EDGE_DASH: Record<string, string | undefined> = {
  active: undefined,
  suggested: "6 5",
  removed: "2 4",
};

const TYPE_ORDER = ["profile", "phone", "payment_handle", "rib", "image_hash", "name"];

function rank(m: Member): number {
  const i = TYPE_ORDER.indexOf(m.type);
  return i < 0 ? TYPE_ORDER.length : i;
}

export interface GraphData {
  nodes: { member: Member; inside: boolean }[];
  edges: Edge[];
  hidden: number;
  total: number;
}

export function graphOf(
  cluster: Pick<Cluster, "members" | "neighbours" | "edges">,
  { maxNodes = GRAPH_MAX_NODES, removed = false }: { maxNodes?: number; removed?: boolean } = {},
): GraphData {
  const inside = [...cluster.members].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  const outside = [...cluster.neighbours].sort(
    (a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id),
  );
  const all = [
    ...inside.map((member) => ({ member, inside: true })),
    ...outside.map((member) => ({ member, inside: false })),
  ];
  const seen = new Set<string>();
  const unique = all.filter((n) => (seen.has(n.member.id) ? false : (seen.add(n.member.id), true)));
  const nodes = unique.slice(0, maxNodes);
  const drawn = new Set(nodes.map((n) => n.member.id));
  const edges = cluster.edges.filter(
    (e) => (removed || e.status !== "removed") && drawn.has(e.a) && drawn.has(e.b) && e.a !== e.b,
  );
  return { nodes, edges, hidden: unique.length - nodes.length, total: unique.length };
}

export interface Point {
  x: number;
  y: number;
}

export function layout(
  ids: readonly string[],
  links: readonly { a: string; b: string }[],
  box: GraphBox = GRAPH_BOX,
  iterations = 260,
): Map<string, Point> {
  const n = ids.length;
  const cx = box.width / 2;
  const cy = box.height / 2;
  const out = new Map<string, Point>();
  if (n === 0) return out;
  if (n === 1) {
    out.set(ids[0], { x: cx, y: cy });
    return out;
  }
  const index = new Map(ids.map((id, i) => [id, i]));
  const radius = Math.min(box.width, box.height) / 3;
  const pos = ids.map((_, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
  });
  const pairs = links
    .map((l) => [index.get(l.a), index.get(l.b)] as const)
    .filter((p): p is readonly [number, number] => p[0] != null && p[1] != null && p[0] !== p[1]);
  const area = (box.width - 2 * box.pad) * (box.height - 2 * box.pad);
  const k = Math.sqrt(area / n) * 0.75;
  let temp = box.width / 8;
  const cool = temp / (iterations + 1);
  for (let step = 0; step < iterations; step++) {
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i].x - pos[j].x;
        const dy = pos[i].y - pos[j].y;
        const d = Math.max(0.01, Math.hypot(dx, dy));
        const f = (k * k) / d;
        disp[i].x += (dx / d) * f;
        disp[i].y += (dy / d) * f;
        disp[j].x -= (dx / d) * f;
        disp[j].y -= (dy / d) * f;
      }
    }
    for (const [i, j] of pairs) {
      const dx = pos[i].x - pos[j].x;
      const dy = pos[i].y - pos[j].y;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      const f = (d * d) / k;
      disp[i].x -= (dx / d) * f;
      disp[i].y -= (dy / d) * f;
      disp[j].x += (dx / d) * f;
      disp[j].y += (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      disp[i].x += (cx - pos[i].x) * 0.05 * (k / 10);
      disp[i].y += (cy - pos[i].y) * 0.05 * (k / 10);
      const d = Math.max(0.01, Math.hypot(disp[i].x, disp[i].y));
      const move = Math.min(d, temp);
      pos[i].x = clamp(pos[i].x + (disp[i].x / d) * move, box.pad, box.width - box.pad);
      pos[i].y = clamp(pos[i].y + (disp[i].y / d) * move, box.pad, box.height - box.pad);
    }
    temp = Math.max(0.5, temp - cool);
  }
  ids.forEach((id, i) => out.set(id, { x: round(pos[i].x), y: round(pos[i].y) }));
  return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 10) / 10;

export function shortLabel(text: string, max = 18): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function reasonsShown(edges: readonly Pick<Edge, "reason">[]): string[] {
  return [...new Set(edges.map((e) => e.reason))].sort();
}
