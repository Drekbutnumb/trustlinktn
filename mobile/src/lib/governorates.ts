// SYNCED FROM frontend/src/lib/governorates.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The 24 governorates in the seven groups the drawings use (Livraison, the product's delivery, "Livré
 * à"). The names come from the API (`GET /reference/stores` governorates, labels fr / ar / en); this
 * only orders them. A code the list doesn't know goes to the last group, so a new row is never lost.
 */

export const GOVERNORATE_GROUPS = [
  { key: "grandTunis", codes: ["tunis", "ariana", "ben_arous", "manouba"] },
  { key: "northEast", codes: ["nabeul", "zaghouan", "bizerte"] },
  { key: "northWest", codes: ["beja", "jendouba", "kef", "siliana"] },
  { key: "centreEast", codes: ["sousse", "monastir", "mahdia", "sfax"] },
  { key: "centreWest", codes: ["kairouan", "kasserine", "sidi_bouzid"] },
  { key: "southEast", codes: ["gabes", "medenine", "tataouine"] },
  { key: "southWest", codes: ["gafsa", "tozeur", "kebili"] },
] as const;

export type GovernorateGroup = (typeof GOVERNORATE_GROUPS)[number]["key"];

/** Codes in group order; unknown codes keep their order at the end of the last group. */
export function groupGovernorates<T extends { code: string }>(
  rows: T[],
): { key: GovernorateGroup; rows: T[] }[] {
  const known = new Set<string>(GOVERNORATE_GROUPS.flatMap((g) => [...g.codes]));
  const groups = GOVERNORATE_GROUPS.map((g) => ({
    key: g.key as GovernorateGroup,
    rows: g.codes
      .map((code) => rows.find((r) => r.code === code))
      .filter((r): r is T => r !== undefined),
  }));
  const rest = rows.filter((r) => !known.has(r.code));
  groups[groups.length - 1].rows.push(...rest);
  return groups.filter((g) => g.rows.length > 0);
}
