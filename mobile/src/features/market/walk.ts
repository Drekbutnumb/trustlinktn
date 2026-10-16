/**
 * The products shown on the Marché, in their order, so a product opened from it can go to the
 * previous / next one (the website passes the list to its window: `list`, decision "Marché v2").
 * Kept in memory while the app runs; a product opened from elsewhere (a shared link) has no walk:
 * the Marché adds `?from=market` to the products it opens.
 */
let shown: readonly string[] = [];

export const WALK_PARAM = "from";
export const WALK_VALUE = "market";

/** The Marché's list right now (called as it opens a product). */
export function setWalk(ids: readonly string[]): void {
  shown = [...ids];
}

export function walkList(): readonly string[] {
  return shown;
}
