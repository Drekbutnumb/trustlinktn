import { describe, expect, it } from "vitest";

import { getPathname } from "@/i18n/navigation";
import { defaultLocale, isRtl, localeDir, localeLabels, locales, routing } from "@/i18n/routing";

describe("i18n routing", () => {
  it("supports fr, ar and en with French as default", () => {
    expect(routing.locales).toEqual(["fr", "ar", "en"]);
    expect(routing.defaultLocale).toBe("fr");
    expect(defaultLocale).toBe(routing.defaultLocale);
    expect(locales).toEqual(routing.locales);
  });

  it("hides the prefix for the default locale only", () => {
    expect(routing.localePrefix).toBe("as-needed");
    // "/" is always French: no redirect from the browser language.
    expect(routing.localeDetection).toBe(false);
    expect(getPathname({ locale: "fr", href: "/sign-in" })).toBe("/sign-in");
    expect(getPathname({ locale: "ar", href: "/sign-in" })).toBe("/ar/sign-in");
    expect(getPathname({ locale: "en", href: "/how-we-verify" })).toBe("/en/how-we-verify");
  });

  it("has a short label for every locale (the pill and the phone header read it)", () => {
    expect(locales.map((locale) => localeLabels[locale])).toEqual(["FR", "ع", "EN"]);
  });

  it("marks Arabic as right-to-left", () => {
    expect(localeDir("ar")).toBe("rtl");
    expect(localeDir("fr")).toBe("ltr");
    expect(localeDir("en")).toBe("ltr");
    expect(isRtl("ar")).toBe(true);
    expect(isRtl("xx")).toBe(false);
  });
});
