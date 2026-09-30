import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import { LanguageSwitch } from "@/i18n/LanguageSwitch";

import fr from "../../../messages/fr.json";

// The switch reads the current path from Next; outside the app router we pretend the visitor
// is on the French (unprefixed) "how we verify" page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/how-we-verify",
    useParams: () => ({ locale: "fr" }),
  };
});

function renderSwitch(locale: "fr" | "ar" | "en" = "fr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={fr} timeZone="Africa/Tunis">
      <LanguageSwitch />
    </NextIntlClientProvider>,
  );
}

describe("LanguageSwitch", () => {
  it("renders the FR · ع · EN pill with full language names for assistive tech", () => {
    renderSwitch();
    const nav = screen.getByRole("navigation", { name: "Langue" });
    expect(nav).toHaveAttribute("dir", "ltr");

    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["FR", "ع", "EN"]);
    expect(screen.getByRole("link", { name: "Français" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "العربية" })).toHaveAttribute("lang", "ar");
    expect(screen.getByRole("link", { name: "English" })).toHaveAttribute("hreflang", "en");
  });

  it("keeps the current path and only changes the locale prefix", () => {
    renderSwitch();
    // An explicit locale always carries its prefix, even the default one: the proxy then
    // redirects /fr/... to /... while remembering the choice in the locale cookie.
    expect(screen.getByRole("link", { name: "Français" })).toHaveAttribute("href", "/fr/how-we-verify");
    expect(screen.getByRole("link", { name: "العربية" })).toHaveAttribute("href", "/ar/how-we-verify");
    expect(screen.getByRole("link", { name: "English" })).toHaveAttribute("href", "/en/how-we-verify");
  });

  it("marks the current locale as active", () => {
    renderSwitch();
    expect(screen.getByRole("link", { name: "Français" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "English" })).not.toHaveAttribute("aria-current");
  });
});
