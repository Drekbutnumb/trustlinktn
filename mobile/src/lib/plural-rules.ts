type Category = "zero" | "one" | "two" | "few" | "many" | "other";
type Kind = "cardinal" | "ordinal";

function parts(n: number) {
  const abs = Math.abs(n);
  const i = Math.floor(abs);
  const text = String(abs);
  const dot = text.indexOf(".");
  const v = dot === -1 ? 0 : text.length - dot - 1;
  return { abs, i, v };
}

function cardinal(lang: string, n: number): Category {
  const { abs, i, v } = parts(n);
  if (lang === "ar") {
    if (abs === 0) return "zero";
    if (abs === 1) return "one";
    if (abs === 2) return "two";
    if (v === 0 && i % 100 >= 3 && i % 100 <= 10) return "few";
    if (v === 0 && i % 100 >= 11 && i % 100 <= 99) return "many";
    return "other";
  }
  if (lang === "fr") {
    if (i === 0 || i === 1) return "one";
    if (v === 0 && i !== 0 && i % 1000000 === 0) return "many";
    return "other";
  }
  return i === 1 && v === 0 ? "one" : "other";
}

function ordinal(lang: string, n: number): Category {
  const { i } = parts(n);
  if (lang === "fr") return i === 1 ? "one" : "other";
  if (lang === "en") {
    if (i % 10 === 1 && i % 100 !== 11) return "one";
    if (i % 10 === 2 && i % 100 !== 12) return "two";
    if (i % 10 === 3 && i % 100 !== 13) return "few";
    return "other";
  }
  return "other";
}

const CATEGORIES: Record<string, Record<Kind, Category[]>> = {
  ar: { cardinal: ["zero", "one", "two", "few", "many", "other"], ordinal: ["other"] },
  fr: { cardinal: ["one", "many", "other"], ordinal: ["one", "other"] },
  en: { cardinal: ["one", "other"], ordinal: ["one", "two", "few", "other"] },
};

export function languageOf(locales?: string | readonly string[]): string {
  const first = (Array.isArray(locales) ? locales[0] : locales) ?? "fr";
  const lang = String(first).toLowerCase().split(/[-_]/)[0];
  return lang in CATEGORIES ? lang : "en";
}

export class SimplePluralRules {
  private readonly lang: string;
  private readonly kind: Kind;

  constructor(locales?: string | readonly string[], options?: { type?: Kind }) {
    this.lang = languageOf(locales);
    this.kind = options?.type === "ordinal" ? "ordinal" : "cardinal";
  }

  select(n: number): Category {
    const value = Number(n);
    if (!Number.isFinite(value)) return "other";
    return this.kind === "ordinal" ? ordinal(this.lang, value) : cardinal(this.lang, value);
  }

  resolvedOptions() {
    return { locale: this.lang, type: this.kind, pluralCategories: CATEGORIES[this.lang][this.kind] };
  }

  static supportedLocalesOf(locales?: string | readonly string[]): string[] {
    const list = Array.isArray(locales) ? locales : locales ? [locales] : [];
    return list.filter((l) => String(l).toLowerCase().split(/[-_]/)[0] in CATEGORIES);
  }
}

export function installPluralRules(target: { Intl?: Record<string, unknown> } = globalThis as never): boolean {
  const intl = target.Intl;
  if (!intl || typeof intl.PluralRules === "function") return false;
  intl.PluralRules = SimplePluralRules;
  return true;
}

installPluralRules();

