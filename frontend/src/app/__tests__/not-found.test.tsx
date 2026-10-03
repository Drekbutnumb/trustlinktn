// @vitest-environment jsdom
/**
 * The branded 404 page (src/app/[locale]/not-found.tsx): built from the shared primitives, so it
 * has the panel radius and the outline button of the rest of the app. Guards the regression
 * where a wiped Tailwind default (`rounded-2xl`) left the card with square corners.
 */
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import { ROUTES } from "@/lib/routes";

import fr from "../../../messages/fr.json";
import NotFound from "../[locale]/not-found";

// The i18n Link reads the current route from Next; outside the app router we pretend the
// visitor is on the French (unprefixed) site.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/zzz",
    useParams: () => ({ locale: "fr" }),
  };
});

// Server helper of next-intl: read the French catalog directly.
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => (key: string) => {
    const value = `${namespace}.${key}`
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], fr);
    if (typeof value !== "string") throw new Error(`Missing message ${namespace}.${key}`);
    return value;
  },
}));

async function renderPage() {
  const page = await NotFound();
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      {page}
    </NextIntlClientProvider>,
  );
}

/** Tailwind defaults that src/app/globals.css wipes: they compile to nothing. */
const WIPED = /(?<![\w-])(?:rounded(?:-[a-z]{1,2})?-(?:2xl|3xl|4xl)|shadow-(?:2xs|xs|sm|xl|2xl))\b/;

describe("not-found page", () => {
  it("shows the code, the title and the text from the messages", async () => {
    await renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(fr.errors.notFound.title);
    expect(screen.getByText(fr.errors.notFound.code, { exact: true })).toBeInTheDocument();
    expect(screen.getByText(fr.errors.notFound.text)).toBeInTheDocument();
  });

  it("is a Card with the panel radius token, not a wiped Tailwind default", async () => {
    const { container } = await renderPage();
    const card = container.querySelector('[data-slot="card"]');
    expect(card).not.toBeNull();
    expect(card!.className.split(/\s+/)).toContain("rounded-lg");
    for (const element of container.querySelectorAll("[class]")) {
      expect(element.getAttribute("class")).not.toMatch(WIPED);
    }
  });

  it("links back home with ROUTES.landing and the outline button look", async () => {
    await renderPage();
    const link = screen.getByRole("link", { name: fr.common.actions.backHome });
    expect(link).toHaveAttribute("href", ROUTES.landing);
    const classes = link.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["rounded-md", "border-line-hi", "h-[46px]"]));
  });
});
