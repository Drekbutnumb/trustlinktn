import type { IconName } from "@/components/ui";

export const FACTORS = [
  { key: "type", color: "var(--step-blue)", max: 1.5 },
  { key: "evidence", color: "var(--step-mint)", max: 1 },
  { key: "credibility", color: "var(--seller)", max: 1.5 },
  { key: "outcome", color: "var(--step-amber)", max: 1 },
  { key: "decay", color: "var(--tint-prune-ink)", max: 1 },
] as const;
export type FactorKey = (typeof FACTORS)[number]["key"];

export const LINK_CODES = [
  "same_identity_group",
  "same_device",
  "same_file",
  "similar_photo",
  "same_network",
  "created_together",
] as const;
export type LinkCode = (typeof LINK_CODES)[number];

export const LINK_ICON: Record<LinkCode, IconName> = {
  same_identity_group: "chain",
  same_device: "phone",
  same_file: "copy",
  similar_photo: "picture",
  same_network: "share",
  created_together: "clock",
};

export const HOLD_KINDS = ["claim_spike", "sybil_filing"] as const;

export const PARAMS = ["saturation", "half_life_days", "min_reporters", "enter", "stay"] as const;
export type ParamKey = (typeof PARAMS)[number];

export const WHAT_IF_FIELDS = [
  { key: "score_saturation", param: "saturation", step: 0.1, min: 0.1, max: 100 },
  { key: "corroborated_score_enter", param: "enter", step: 1, min: 0, max: 100 },
  { key: "corroboration_min_reporters", param: "min_reporters", step: 1, min: 1, max: 100 },
  { key: "score_half_life_days", param: "half_life_days", step: 1, min: 1, max: 36500 },
  { key: "score_ip_max_accounts", param: null, step: 1, min: 0, max: 1000 },
  { key: "score_created_together_hours", param: null, step: 1, min: 0, max: 720 },
  { key: "image_phash_max_distance", param: null, step: 1, min: 0, max: 32 },
] as const satisfies readonly {
  key: string;
  param: ParamKey | null;
  step: number;
  min: number;
  max: number;
}[];
export type WhatIfKey = (typeof WHAT_IF_FIELDS)[number]["key"];

export interface ClaimRow {
  claim_id: string;
  group: string;
  weight: number;
  factors: Record<FactorKey, number> | null;
  strength: number | null;
  age_days: number | null;
  live: boolean;
  counted: boolean;
}

export interface LinkRow {
  code: string;
  a: string | null;
  b: string | null;
  distance: number | null;
  accounts: number | null;
  hours: number | null;
  days: number | null;
}

export interface GroupRow {
  group: string;
  claim_ids: string[];
  reporters: number;
  weight: number;
  live: boolean;
  reasons: { code: string; n: number }[];
  links: LinkRow[];
}

export interface HeldRow {
  alert_id: string;
  kind: string;
  since: string | null;
}

export interface Explained {
  score: number;
  raw: number | null;
  candidate_tier: string | null;
  independent_groups: number;
  reviewed: number;
  under_review: number;
  under_final_review: number;
  claims: ClaimRow[];
  groups: GroupRow[];
  held_by: HeldRow[];
  params: Record<ParamKey, number>;
}

const DEFAULT_PARAMS: Record<ParamKey, number> = {
  saturation: 2,
  half_life_days: 365,
  min_reporters: 2,
  enter: 40,
  stay: 30,
};

type Bag = Record<string, unknown>;

const bag = (v: unknown): Bag => (v && typeof v === "object" ? (v as Bag) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function maybe(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function factorsOf(v: unknown): Record<FactorKey, number> | null {
  const f = bag(v);
  if (!FACTORS.every((x) => typeof f[x.key] === "number")) return null;
  return Object.fromEntries(FACTORS.map((x) => [x.key, f[x.key] as number])) as Record<
    FactorKey,
    number
  >;
}

function linkOf(v: unknown): LinkRow {
  const l = bag(v);
  const id = (x: unknown) => (typeof x === "string" ? x : null);
  return {
    code: String(l.code ?? ""),
    a: id(l.a),
    b: id(l.b),
    distance: maybe(l.distance),
    accounts: maybe(l.accounts),
    hours: maybe(l.hours),
    days: maybe(l.days),
  };
}

export function explainOf(breakdown: unknown, score: number): Explained {
  const b = bag(breakdown);
  const p = bag(b.params);
  const claims = list(b.claims)
    .map(bag)
    .filter((c) => typeof c.claim_id === "string")
    .map((c) => ({
      claim_id: c.claim_id as string,
      group: String(c.group ?? ""),
      weight: num(c.weight),
      factors: factorsOf(c.factors),
      strength: maybe(c.strength),
      age_days: maybe(c.age_days),
      live: c.live !== false,
      counted: c.counted !== false,
    }));
  const groups = list(b.groups)
    .map(bag)
    .map((g) => ({
      group: String(g.group ?? ""),
      claim_ids: list(g.claim_ids).filter((x): x is string => typeof x === "string"),
      reporters: num(g.reporters, 1),
      weight: num(g.weight),
      live: g.live !== false,
      reasons: Object.entries(bag(g.reasons))
        .map(([code, n]) => ({ code, n: num(n) }))
        .sort((x, y) => y.n - x.n || x.code.localeCompare(y.code)),
      links: list(g.links).map(linkOf),
    }));
  return {
    score: num(b.score, score),
    raw: maybe(b.raw),
    candidate_tier: typeof b.candidate_tier === "string" ? b.candidate_tier : null,
    independent_groups: num(b.independent_groups),
    reviewed: num(b.reviewed),
    under_review: num(b.under_review),
    under_final_review: num(b.under_final_review),
    claims,
    groups: groups.length ? groups : groupsFromClaims(claims),
    held_by: list(b.held_by)
      .map(bag)
      .map((h) => ({
        alert_id: String(h.alert_id ?? ""),
        kind: String(h.kind ?? ""),
        since: typeof h.since === "string" ? h.since : null,
      })),
    params: Object.fromEntries(PARAMS.map((k) => [k, num(p[k], DEFAULT_PARAMS[k])])) as Record<
      ParamKey,
      number
    >,
  };
}

export function groupsFromClaims(claims: readonly ClaimRow[]): GroupRow[] {
  const by = new Map<string, ClaimRow[]>();
  for (const c of claims) by.set(c.group, [...(by.get(c.group) ?? []), c]);
  return [...by.entries()]
    .map(([group, rows]) => ({
      group,
      claim_ids: rows.map((r) => r.claim_id),
      reporters: 1,
      weight: Math.max(...rows.map((r) => r.weight)),
      live: rows.some((r) => r.live),
      reasons: [],
      links: [],
    }))
    .sort((x, y) => y.weight - x.weight);
}

export function rawOf(e: Pick<Explained, "raw" | "groups">): number {
  return e.raw ?? e.groups.reduce((s, g) => s + g.weight, 0);
}

export function groupLetter(i: number): string {
  let n = i;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

export function lettersByGroup(groups: readonly Pick<GroupRow, "group">[]): Map<string, string> {
  return new Map(groups.map((g, i) => [g.group, groupLetter(i)]));
}

export function factorFill(key: FactorKey, value: number): number {
  const f = FACTORS.find((x) => x.key === key);
  return Math.max(0, Math.min(1, value / (f?.max ?? 1)));
}

export function knownLink(code: string): LinkCode | null {
  return (LINK_CODES as readonly string[]).includes(code) ? (code as LinkCode) : null;
}

export function scoreAt(raw: number, saturation: number): number {
  return 100 * (1 - Math.exp(-Math.max(0, raw) / Math.max(0.0001, saturation)));
}

export interface CurveBox {
  width: number;
  height: number;
  padStart: number;
  padEnd: number;
  padTop: number;
  padBottom: number;
}

export const CURVE_BOX: CurveBox = {
  width: 520,
  height: 220,
  padStart: 34,
  padEnd: 14,
  padTop: 12,
  padBottom: 28,
};

export function curveMaxRaw(raw: number, saturation: number): number {
  return Math.max(saturation * 3, raw * 1.25, 0.5);
}

export function rawX(raw: number, maxRaw: number, box: CurveBox = CURVE_BOX): number {
  const inner = box.width - box.padStart - box.padEnd;
  return box.padStart + (Math.max(0, raw) / (maxRaw || 1)) * inner;
}

export function scoreY(score: number, box: CurveBox = CURVE_BOX): number {
  const inner = box.height - box.padTop - box.padBottom;
  return box.padTop + inner - (Math.max(0, Math.min(100, score)) / 100) * inner;
}

export function curvePath(
  saturation: number,
  maxRaw: number,
  box: CurveBox = CURVE_BOX,
  steps = 60,
): string {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const raw = (maxRaw * i) / steps;
    const x = rawX(raw, maxRaw, box).toFixed(1);
    const y = scoreY(scoreAt(raw, saturation), box).toFixed(1);
    return `${i ? "L" : "M"}${x},${y}`;
  }).join(" ");
}

export interface CurveStep {
  group: string;
  raw: number;
  score: number;
  gain: number;
}

export function curveSteps(groups: readonly GroupRow[], saturation: number): CurveStep[] {
  let raw = 0;
  let before = 0;
  return [...groups]
    .sort((x, y) => y.weight - x.weight)
    .map((g) => {
      raw += g.weight;
      const score = scoreAt(raw, saturation);
      const step = { group: g.group, raw, score, gain: score - before };
      before = score;
      return step;
    });
}

export function rawTicks(maxRaw: number): number[] {
  const step = maxRaw <= 2 ? 0.5 : maxRaw <= 6 ? 1 : maxRaw <= 15 ? 2.5 : 5;
  return Array.from({ length: Math.floor(maxRaw / step) + 1 }, (_, i) => i * step);
}

export function settingsOf(
  values: Partial<Record<WhatIfKey, string>>,
): Partial<Record<WhatIfKey, number>> {
  const out: Partial<Record<WhatIfKey, number>> = {};
  for (const f of WHAT_IF_FIELDS) {
    const raw = values[f.key]?.trim().replace(",", ".");
    if (!raw) continue;
    const v = Number(raw);
    if (Number.isFinite(v) && v >= f.min && v <= f.max) out[f.key] = v;
  }
  return out;
}

export function invalidFields(values: Partial<Record<WhatIfKey, string>>): WhatIfKey[] {
  const ok = settingsOf(values);
  return WHAT_IF_FIELDS.filter((f) => values[f.key]?.trim() && ok[f.key] === undefined).map(
    (f) => f.key,
  );
}
