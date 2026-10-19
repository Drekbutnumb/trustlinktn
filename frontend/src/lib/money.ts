export function dinars(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
}

function numberLocale(locale: string): string {
  return locale === "ar" ? "ar-TN-u-nu-latn" : locale;
}

export function formatDinars(value: string | number | null | undefined, locale: string): string {
  const n = dinars(value);
  if (n === null) return "";
  return new Intl.NumberFormat(numberLocale(locale), { maximumFractionDigits: 3 }).format(n);
}

export function formatNumber(value: number, locale: string, decimals = 1): string {
  return new Intl.NumberFormat(numberLocale(locale), { maximumFractionDigits: decimals }).format(
    value,
  );
}

export function totalOf(
  price: string | number | null | undefined,
  fee: string | number | null | undefined,
): number | null {
  const p = dinars(price);
  if (p === null) return null;
  return Math.round((p + (dinars(fee) ?? 0)) * 1000) / 1000;
}
