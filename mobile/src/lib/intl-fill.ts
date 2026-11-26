import { LIST_JOINS, RELATIVE, RELATIVE_AUTO } from "./intl-data";
import { languageOf, SimplePluralRules } from "./plural-rules";

type Locales = string | readonly string[];
type Part = { type: string; value: string };

const UNITS: Record<string, string> = {
  second: "second",
  seconds: "second",
  minute: "minute",
  minutes: "minute",
  hour: "hour",
  hours: "hour",
  day: "day",
  days: "day",
  week: "week",
  weeks: "week",
  month: "month",
  months: "month",
  year: "year",
  years: "year",
};

export class SimpleRelativeTimeFormat {
  private readonly lang: string;
  private readonly numeric: "always" | "auto";

  constructor(locales?: Locales, options?: { numeric?: "always" | "auto"; style?: string }) {
    this.lang = languageOf(locales);
    this.numeric = options?.numeric === "auto" ? "auto" : "always";
  }

  format(value: number, unit: string): string {
    const u = UNITS[unit];
    if (!u) throw new RangeError(`Invalid unit argument for format() '${unit}'`);
    const n = Number(value);
    if (!Number.isFinite(n)) throw new RangeError("Invalid number value");
    if (this.numeric === "auto") {
      const special = RELATIVE_AUTO[this.lang][u][Object.is(n, -0) ? "-0" : String(n)];
      if (special) return special;
    }
    const past = n < 0 || Object.is(n, -0);
    const abs = Math.abs(n);
    const table = RELATIVE[this.lang][u][past ? "past" : "future"];
    const pattern = table[new SimplePluralRules(this.lang).select(abs)] ?? table.other;
    return pattern.replace("{0}", new Intl.NumberFormat(this.lang).format(abs));
  }

  formatToParts(value: number, unit: string): Part[] {
    return [{ type: "literal", value: this.format(value, unit) }];
  }

  resolvedOptions() {
    return { locale: this.lang, style: "long", numeric: this.numeric, numberingSystem: "latn" };
  }

  static supportedLocalesOf(locales?: Locales): string[] {
    const list = Array.isArray(locales) ? locales : locales ? [locales] : [];
    return list.filter((l) => String(l).toLowerCase().split(/[-_]/)[0] in LIST_JOINS);
  }
}

export class SimpleListFormat {
  private readonly lang: string;

  constructor(locales?: Locales, _options?: { type?: string; style?: string }) {
    this.lang = languageOf(locales);
  }

  formatToParts(list: Iterable<unknown>): Part[] {
    const items = Array.from(list, String);
    const joins = LIST_JOINS[this.lang];
    const el = (value: string): Part => ({ type: "element", value });
    const lit = (value: string): Part => ({ type: "literal", value });
    if (items.length === 0) return [];
    if (items.length === 1) return [el(items[0])];
    if (items.length === 2) return [el(items[0]), lit(joins.pair), el(items[1])];
    const parts: Part[] = [el(items[0]), lit(joins.start), el(items[1])];
    for (const item of items.slice(2, -1)) parts.push(lit(joins.middle), el(item));
    parts.push(lit(joins.end), el(items[items.length - 1]));
    return parts;
  }

  format(list: Iterable<unknown>): string {
    return this.formatToParts(list)
      .map((p) => p.value)
      .join("");
  }

  resolvedOptions() {
    return { locale: this.lang, type: "conjunction", style: "long" };
  }

  static supportedLocalesOf(locales?: Locales): string[] {
    return SimpleRelativeTimeFormat.supportedLocalesOf(locales);
  }
}

export function installIntlFill(target: { Intl?: Record<string, unknown> } = globalThis as never): string[] {
  const intl = target.Intl;
  if (!intl) return [];
  const added: string[] = [];
  if (typeof intl.RelativeTimeFormat !== "function") {
    intl.RelativeTimeFormat = SimpleRelativeTimeFormat;
    added.push("RelativeTimeFormat");
  }
  if (typeof intl.ListFormat !== "function") {
    intl.ListFormat = SimpleListFormat;
    added.push("ListFormat");
  }
  return added;
}

installIntlFill();
