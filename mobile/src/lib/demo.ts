export const DEMO_STORES = {
  corroborated: "tiktok.com/@bestdeals.tn.demo",
  resolved: "instagram.com/chic.store.demo",
  unknown: "instagram.com/nouvelle.boutique.demo",
} as const;

export const DEMO_NUMBERS = {
  anyTunisian: "+216 22 123 456",
  buyerWithRefusals: "+216 29 510 107",
} as const;

const COUNTRY_PREFIX = "+216 ";

export function withoutCountryCode(number: string): string {
  return number.startsWith(COUNTRY_PREFIX) ? number.slice(COUNTRY_PREFIX.length) : number;
}
