import { installPluralRules, SimplePluralRules } from "../plural-rules";

describe("plural rules for phones without Intl.PluralRules", () => {
  it("agrees with the full rules for French, Arabic and English", () => {
    for (const locale of ["fr", "ar", "en"]) {
      const ours = new SimplePluralRules(locale);
      const real = new Intl.PluralRules(locale);
      for (const n of [0, 1, 2, 3, 5, 10, 11, 12, 21, 99, 100, 101, 102, 111, 1000, 1.5, 1000000]) {
        expect([locale, n, ours.select(n)]).toEqual([locale, n, real.select(n)]);
      }
    }
  });

  it("agrees for ordinals", () => {
    for (const locale of ["fr", "ar", "en"]) {
      const ours = new SimplePluralRules(locale, { type: "ordinal" });
      const real = new Intl.PluralRules(locale, { type: "ordinal" });
      for (const n of [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101]) {
        expect([locale, n, ours.select(n)]).toEqual([locale, n, real.select(n)]);
      }
    }
  });

  it("installs only where the phone has none", () => {
    expect(installPluralRules({ Intl: { PluralRules: Intl.PluralRules } })).toBe(false);
    const bare: { Intl: Record<string, unknown> } = { Intl: {} };
    expect(installPluralRules(bare)).toBe(true);
    expect(bare.Intl.PluralRules).toBe(SimplePluralRules);
  });
});
