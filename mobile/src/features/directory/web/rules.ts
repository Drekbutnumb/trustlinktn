// SYNCED FROM frontend/src/features/directory/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The directory's rules (pure, tested in `__tests__/rules.test.ts`): the filters as they travel in
 * the URL and to the API, a store's tag, its name and where its card leads.
 */
import { scanReportHref, storeHref } from "@/lib/routes";

import { DEFAULT_SORT, NATIVE_PLATFORM, PARAMS, SORTS, type Kind, type Sort } from "./data";

export interface Filters {
  /** A handle or a part of a link (the API matches both). */
  q: string;
  /** A platform code of `GET /reference` (`trustlinktn`: the stores born here). */
  platform: string | null;
  /** A community slug: the stores that post there. */
  community: string | null;
  sort: Sort;
}

export const NO_FILTERS: Filters = { q: "", platform: null, community: null, sort: DEFAULT_SORT };

/** The API's own limits on the query (`max_length`). */
const MAX = { q: 128, platform: 32, community: 48 } as const;

const clean = (value: string | null | undefined, max: number): string | null => {
  const v = (value ?? "").trim();
  return v ? v.slice(0, max) : null;
};

/** The filters a URL holds (an unknown sort is the default one). */
export function filtersOf(params: { get(key: string): string | null }): Filters {
  const sort = params.get(PARAMS.sort);
  return {
    q: clean(params.get(PARAMS.q), MAX.q) ?? "",
    platform: clean(params.get(PARAMS.platform), MAX.platform),
    community: clean(params.get(PARAMS.community), MAX.community),
    sort: (SORTS as readonly string[]).includes(sort ?? "") ? (sort as Sort) : DEFAULT_SORT,
  };
}

/** The URL's query for these filters ("" for none; the default sort is left out). */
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

/** `GET /directory/stores` query: only what is set (a cursor is bound to these filters). */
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

/** One key per list: a new key starts the list again from its first page. */
export function filterKey(f: Filters): string {
  return searchOf(f) || "all";
}

export function isFiltered(f: Filters): boolean {
  return !!f.q.trim() || !!f.platform || !!f.community;
}

/**
 * The store's tag: "Vérifiée" (a code on its page elsewhere) or "Vérifiée sur TrustLinkTN" (born
 * here). A store born here never gets the plain tag, even when the API leaves the kind out.
 */
export function tagOf(card: {
  verified: boolean;
  verification_kind?: Kind | null;
  platform: string;
}): Kind | null {
  if (card.verification_kind === "native" || card.platform === NATIVE_PLATFORM) return "native";
  if (card.verification_kind === "social") return "social";
  return card.verified ? "social" : null;
}

/** The store's name: the name of its page when known, else its handle ("@chic.store.demo"). */
export function nameOf(card: { display_name: string }, page?: { name?: string | null } | null) {
  return page?.name?.trim() || card.display_name;
}

/** Where its card leads: its page on TrustLinkTN, else its public report in Vérifier. */
export function hrefOf(card: { url: string }, slug: string | null | undefined): string {
  return slug ? storeHref(slug) : scanReportHref(card.url);
}

/** The handle line under the name: "@handle", or the link without its scheme. */
export function handleOf(card: { handle: string | null; url: string }): string {
  if (card.handle) return `@${card.handle.replace(/^@/, "")}`;
  return card.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** Two letters for the store's mark ("Chic Store" → "CS", "@safa" → "SA"). */
export function initialsOf(name: string): string {
  const words = name
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]!.slice(0, 1) + words[1]!.slice(0, 1)).toUpperCase();
}
