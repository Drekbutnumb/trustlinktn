// SYNCED FROM frontend/src/lib/demo.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Inputs of the demo seed that the pages show as examples, spelled once.
 *
 * They come from the backend's demo seed (backend/app/demo/seed.py and personas.py): fictional
 * stores (`*.demo` handles) and fictional numbers, never a real company or person. The hero
 * (typewriter samples), the scan console ("Essayer :" chips) and the role cards (mini demos) read
 * them here, so a change in the seed is one edit. The Playwright fixture `demo` in
 * `e2e/fixtures.ts` lists the same values under the same names (it stays a separate copy on
 * purpose: the end-to-end tests check the pages against the real seed, not against this file).
 *
 * Only what can be typed in the scanner lives here. Facts drawn in a mini demo (amounts, dates,
 * counts) stay in the data file of their feature.
 */

/** Store links (public: they may be shown and may travel in a URL). */
export const DEMO_STORES = {
  /** 3 independent buyers, not answered, photos also on other stores: the drawn report. */
  corroborated: "tiktok.com/@bestdeals.tn.demo",
  /** Resolved by agreement, owner verified, confirmed orders. */
  resolved: "instagram.com/chic.store.demo",
  /** Not in the seed: all zeros, "nouvelle sur notre radar". */
  unknown: "instagram.com/nouvelle.boutique.demo",
} as const;

/** Phone numbers, as the paste box formats them (`+216 XX XXX XXX`). Never put one in a URL. */
export const DEMO_NUMBERS = {
  /** Any Tunisian number, nobody reported it: in buyer mode the scanner shows the sign-up gate. */
  anyTunisian: "+216 22 123 456",
  /**
   * The `buyer_problem` persona: 2 refused parcels from 2 stores (store mode, buyer report).
   * A party with reports on record: wherever it is shown it must be marked "démo".
   */
  buyerWithRefusals: "+216 29 510 107",
} as const;

const COUNTRY_PREFIX = "+216 ";

/** `+216 22 123 456` -> `22 123 456`: the number as people write it in a chat, without the country code. */
export function withoutCountryCode(number: string): string {
  return number.startsWith(COUNTRY_PREFIX) ? number.slice(COUNTRY_PREFIX.length) : number;
}
