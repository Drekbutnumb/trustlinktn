import { installIntlFill, SimpleListFormat, SimpleRelativeTimeFormat } from "../intl-fill";

const UNITS = ["second", "minute", "hour", "day", "week", "month", "year"] as const;
const VALUES = [-0, 0, 1, -1, 2, -2, 3, -3, 5, -5, 11, -11, 21, -21, 100, -100, 101, -102, 1000000];

describe("relative times for phones without Intl.RelativeTimeFormat", () => {
  it.each(["fr", "ar", "en"])("matches the full rules in %s", (locale) => {
    for (const numeric of ["always", "auto"] as const) {
      const ours = new SimpleRelativeTimeFormat(locale, { numeric });
      const real = new Intl.RelativeTimeFormat(locale, { numeric });
      for (const unit of UNITS) {
        for (const v of VALUES) {
          expect([numeric, unit, v, ours.format(v, unit)]).toEqual([numeric, unit, v, real.format(v, unit)]);
        }
      }
    }
  });

  it("accepts plural unit names and refuses unknown ones", () => {
    const f = new SimpleRelativeTimeFormat("en");
    expect(f.format(-3, "days")).toBe(new Intl.RelativeTimeFormat("en").format(-3, "days"));
    expect(() => f.format(1, "fortnight")).toThrow(RangeError);
  });
});

describe("lists for phones without Intl.ListFormat", () => {
  it.each(["fr", "ar", "en"])("matches the full rules in %s", (locale) => {
    const ours = new SimpleListFormat(locale);
    const real = new Intl.ListFormat(locale, { type: "conjunction", style: "long" });
    const words = ["photo", "reçu", "colis", "facture", "message"];
    for (let n = 0; n <= words.length; n++) {
      const list = words.slice(0, n);
      expect(ours.format(list)).toBe(real.format(list));
      expect(ours.formatToParts(list)).toEqual(real.formatToParts(list));
    }
  });
});

describe("install", () => {
  it("adds only what is missing", () => {
    expect(installIntlFill({ Intl: { RelativeTimeFormat: Intl.RelativeTimeFormat, ListFormat: Intl.ListFormat } })).toEqual([]);
    const bare: { Intl: Record<string, unknown> } = { Intl: {} };
    expect(installIntlFill(bare)).toEqual(["RelativeTimeFormat", "ListFormat"]);
    expect(bare.Intl.RelativeTimeFormat).toBe(SimpleRelativeTimeFormat);
  });
});
