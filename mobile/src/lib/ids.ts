// SYNCED FROM frontend/src/lib/ids.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * A short, readable form of an id for a staff screen ("#c4293c83"). The ids are UUIDv7: their head
 * is the creation time, the same for rows made together, so the random TAIL is what tells two ids
 * apart. A short id (or anything that is not hex) is shown whole.
 */
export function shortId(id: string | null | undefined, size = 8): string {
  if (!id) return "";
  const hex = id.replace(/-/g, "");
  if (hex.length <= size || !/^[0-9a-f]+$/i.test(hex)) return id;
  return hex.slice(-size);
}
