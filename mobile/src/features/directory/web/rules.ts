import { scanReportHref, storeHref } from "@/lib/routes";

import { DEFAULT_SORT, NATIVE_PLATFORM, PARAMS, SORTS, type Kind, type Sort } from "./data";

export interface Filters {
  q: string;
  platform: string | null;
  community: string | null;
  sort: Sort;
}

export const NO_FILTERS: Filters = { q: "", platform: null, community: null, sort: DEFAULT_SORT };

const MAX = { q: 128, platform: 32, community: 48 } as const;

const clean = (value: string | null | undefined, max: number): string | null => {
  const v = (value ?? "").trim();
  return v ? v.slice(0, max) : null;
};

export function filtersOf(params: { get(key: string): string | null }): Filters {
  const sort = params.get(PARAMS.sort);
  return {
    q: clean(params.get(PARAMS.q), MAX.q) ?? "",
    platform: clean(params.get(PARAMS.platform), MAX.platform),
    community: clean(params.get(PARAMS.community), MAX.community),
    sort: (SORTS as readonly string[]).includes(sort ?? "") ? (sort as Sort) : DEFAULT_SORT,
  };
}

export function searchOf(f: Filters): string {
  const out = new URLSearchParams();
  const q = f.q.trim();
  if (q) out.set(PARAMS.q, q);
  if (f.platform) out.set(PARAMS.platform, f.platform);
  if (f.community) out.set(PARAMS.community, f.community);
  if (f.sort !== DEFAULT_SORT) out.set(PARAMS.sort, f.sort);
  const s = out.toString();
  return s ? `?${s}` : "";
}

export function queryOf(f: Filters, cursor: string | null, limit: number) {
  const q = f.q.trim().replace(/^@/, "");
  return {
    q: q || undefined,
    platform: f.platform ?? undefined,
    community: f.community ?? undefined,
    sort: f.sort,
    cursor: cursor ?? undefined,
    limit,
  };
}

export function filterKey(f: Filters): string {
  return searchOf(f) || "all";
}

export function isFiltered(f: Filters): boolean {
  return !!f.q.trim() || !!f.platform || !!f.community;
}

export function tagOf(card: {
  verified: boolean;
  verification_kind?: Kind | null;
  platform: string;
}): Kind | null {
  if (card.verification_kind === "native" || card.platform === NATIVE_PLATFORM) return "native";
  if (card.verification_kind === "social") return "social";
  return card.verified ? "social" : null;
}

export function nameOf(card: { display_name: string }, page?: { name?: string | null } | null) {
  return page?.name?.trim() || card.display_name;
}

export function hrefOf(card: { url: string }, slug: string | null | undefined): string {
  return slug ? storeHref(slug) : scanReportHref(card.url);
}

export function handleOf(card: { handle: string | null; url: string }): string {
  if (card.handle) return `@${card.handle.replace(/^@/, "")}`;
  return card.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function initialsOf(name: string): string {
  const words = name
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]!.slice(0, 1) + words[1]!.slice(0, 1)).toUpperCase();
}
