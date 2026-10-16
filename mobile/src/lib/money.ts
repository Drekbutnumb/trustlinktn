// SYNCED FROM frontend/src/lib/money.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Amounts in dinars as the API sends them ("89.000", three decimals for millimes). Shared by the
 * Marché, the store's catalogue and orders: no money passes through the site, these are only the
 * numbers a buyer gives to the delivery person.
 */

/** "89.000" → 89; "89.500" → 89.5; null / "" / garbage → null. */
export function dinars(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
}

/** The number locale of a page language: Arabic pages keep Latin digits (Tunisian usage). */
function numberLocale(locale: string): string {
  return locale === "ar" ? "ar-TN-u-nu-latn" : locale;
}

/** "89", "89,5", "1 250" in French; the locale decides separators. Never more than 3 decimals. */
export function formatDinars(value: string | number | null | undefined, locale: string): string {
  const n = dinars(value);
  if (n === null) return "";
  return new Intl.NumberFormat(numberLocale(locale), { maximumFractionDigits: 3 }).format(n);
}

/**
 * Any other number said in a sentence (a median of days, an average of stars, a percentage):
 * "4,2" and "1,5" in French, never the "4.2" of a raw value; at most `decimals` decimals.
 */
export function formatNumber(value: number, locale: string, decimals = 1): string {
  return new Intl.NumberFormat(numberLocale(locale), { maximumFractionDigits: decimals }).format(
    value,
  );
}

/** Price + delivery fee (+ nothing else: no fee is ever taken by the site). */
export function totalOf(
  price: string | number | null | undefined,
  fee: string | number | null | undefined,
): number | null {
  const p = dinars(price);
  if (p === null) return null;
  return Math.round((p + (dinars(fee) ?? 0)) * 1000) / 1000;
}
