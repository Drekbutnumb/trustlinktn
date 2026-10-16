/**
 * The phone's own rules of the directory (pure, tested in `__tests__/logic.test.ts`); the website's
 * rules are in `web/rules.ts` (filters, the tag, the name, where a card leads).
 */
import type { StorePageRef } from "./web/api";
import { DEFAULT_SORT, NATIVE_PLATFORM } from "./web/data";
import type { Filters } from "./web/rules";

/** The route's own keys (`/stores?q=&platform=&community=&sort=`): a filtered list is a link. */
export type RouteParams = Record<"q" | "platform" | "community" | "sort", string | undefined>;

/** What `router.setParams` gets for these filters (`undefined` takes a key out of the route). */
export function routeParamsOf(f: Filters): RouteParams {
  const q = f.q.trim();
  return {
    q: q || undefined,
    platform: f.platform ?? undefined,
    community: f.community ?? undefined,
    sort: f.sort !== DEFAULT_SORT ? f.sort : undefined,
  };
}

/** A route param as one string or null (Expo Router may give an array for a repeated key). */
export function paramOf(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v : null;
}

/** How many filters of the sheet are on (the platform, the community): the button's count. */
export function sheetFilters(f: Filters): number {
  return (f.platform ? 1 : 0) + (f.community ? 1 : 0);
}

/**
 * The platforms to filter by, from `GET /reference` (with its own words), then the stores born on
 * TrustLinkTN when the reference does not list them. None until the reference answers.
 */
export function platformChoices(
  platforms: readonly { code: string; name: string }[] | null | undefined,
): { code: string; fallback: string }[] {
  if (!platforms) return [];
  const rows = platforms.map((p) => ({ code: p.code, fallback: p.name }));
  if (!rows.some((p) => p.code === NATIVE_PLATFORM))
    rows.push({ code: NATIVE_PLATFORM, fallback: "TrustLinkTN" });
  return rows;
}

/** A next page after the cards already shown, never the same store twice. */
export function appendCards<T extends { profile_id: string }>(
  shown: readonly T[],
  page: readonly T[],
): T[] {
  const known = new Set(shown.map((c) => c.profile_id));
  return [...shown, ...page.filter((c) => !known.has(c.profile_id))];
}

/**
 * Each card's page on TrustLinkTN: the card's own `page_slug` / `page_name` when it carries them,
 * else what `GET /public/stores/by-profile/{id}` answered (`undefined` while asking, `null` for a
 * store without a page).
 */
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

/** The cards whose page must be asked for (an older answer without `page_slug`). */
export function cardsToLookUp(cards: readonly { profile_id: string; page_slug?: string | null }[]) {
  return cards.filter((c) => !c.page_slug).map((c) => c.profile_id);
}
