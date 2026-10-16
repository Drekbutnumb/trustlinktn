// SYNCED FROM frontend/src/features/market/components/labels.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Names of the catalogue's codes (categories, option values, conditions…) in the reader's language,
 * from `GET /reference/catalogue` (labels fr / ar / en in the rows). A code the reference doesn't
 * know reads as itself, so a new row never breaks a card.
 */
import type { CatalogueReference } from "../api";

export interface Labels {
  category: (code: string) => string;
  value: (axis: string, code: string) => string;
  axis: (code: string) => string;
  condition: (code: string) => string;
}

type Named = { code: string; name: { fr: string; ar: string; en: string } };

function pick(row: Named | undefined, locale: string, code: string): string {
  if (!row) return code;
  return row.name[locale as "fr" | "ar" | "en"] ?? row.name.fr;
}

export function labelsOf(ref: CatalogueReference | null, locale: string): Labels {
  const categories = new Map((ref?.categories ?? []).map((c) => [c.code, c as Named]));
  const conditions = new Map((ref?.conditions ?? []).map((c) => [c.code, c as Named]));
  const values = new Map<string, Named>();
  const axes = new Map((ref?.option_axes ?? []).map((a) => [a.code, a as Named]));
  for (const axis of ref?.option_axes ?? []) {
    for (const v of axis.values) values.set(`${axis.code}:${v.code}`, v as Named);
  }
  return {
    category: (code) => pick(categories.get(code), locale, code),
    condition: (code) => pick(conditions.get(code), locale, code),
    value: (axis, code) => pick(values.get(`${axis}:${code}`), locale, code),
    axis: (code) => pick(axes.get(code), locale, code),
  };
}
