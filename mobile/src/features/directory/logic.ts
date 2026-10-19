import type { StorePageRef } from "./web/api";
import { DEFAULT_SORT, NATIVE_PLATFORM } from "./web/data";
import type { Filters } from "./web/rules";

export type RouteParams = Record<"q" | "platform" | "community" | "sort", string | undefined>;

export function routeParamsOf(f: Filters): RouteParams {
  const q = f.q.trim();
  return {
    q: q || undefined,
    platform: f.platform ?? undefined,
    community: f.community ?? undefined,
    sort: f.sort !== DEFAULT_SORT ? f.sort : undefined,
  };
}

export function paramOf(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v : null;
}

export function sheetFilters(f: Filters): number {
  return (f.platform ? 1 : 0) + (f.community ? 1 : 0);
}

export function platformChoices(
  platforms: readonly { code: string; name: string }[] | null | undefined,
): { code: string; fallback: string }[] {
  if (!platforms) return [];
  const rows = platforms.map((p) => ({ code: p.code, fallback: p.name }));
  if (!rows.some((p) => p.code === NATIVE_PLATFORM))
    rows.push({ code: NATIVE_PLATFORM, fallback: "TrustLinkTN" });
  return rows;
}

export function appendCards<T extends { profile_id: string }>(
  shown: readonly T[],
  page: readonly T[],
): T[] {
  const known = new Set(shown.map((c) => c.profile_id));
  return [...shown, ...page.filter((c) => !known.has(c.profile_id))];
}

export function pagesOf(
  cards: readonly { profile_id: string; page_slug?: string | null; page_name?: string | null }[],
  looked: ReadonlyMap<string, StorePageRef | null>,
): Map<string, StorePageRef | null> {
  const known = new Map(looked);
  for (const c of cards) {
    if (c.page_slug) known.set(c.profile_id, { slug: c.page_slug, name: c.page_name ?? null });
  }
  return known;
}

export function cardsToLookUp(cards: readonly { profile_id: string; page_slug?: string | null }[]) {
  return cards.filter((c) => !c.page_slug).map((c) => c.profile_id);
}
