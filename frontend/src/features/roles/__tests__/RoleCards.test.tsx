// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { RoleCards } from "@/features/roles";

import fr from "../../../../messages/fr.json";
import { ROLES, ROLE_DEMO_FACTS, ROLE_ROUTES, type RoleId } from "../data";

// The i18n Link reads the current route from Next; outside the app router we pretend the
// visitor is on the French (unprefixed) landing page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/",
    useParams: () => ({ locale: "fr" }),
  };
});

afterEach(cleanup);

type RoleMessages = { eyebrow: string; title: string; link: string; note?: string };
const roleMessages = (id: RoleId): RoleMessages => fr.roles[id];

function renderCards(locale: "fr" | "ar" | "en" = "fr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={fr} timeZone="Africa/Tunis">
      <RoleCards />
    </NextIntlClientProvider>,
  );
}

describe("RoleCards", () => {
  it("renders one card per item of the data array, in order", () => {
    renderCards();
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(ROLES.length);
    expect(cards.map((card) => card.dataset.role)).toEqual(ROLES.map((role) => role.id));
  });

  it("shows the eyebrow, title and link of every role from the French copy", () => {
    renderCards();
    const cards = screen.getAllByRole("article");
    for (const role of ROLES) {
      const copy = roleMessages(role.id);
      const article = cards.find((card) => card.dataset.role === role.id)!;
      expect(within(article).getByText(copy.eyebrow)).toBeInTheDocument();
      expect(
        within(article).getByRole("heading", { level: 3, name: copy.title }),
      ).toBeInTheDocument();
      expect(within(article).getByRole("link", { name: copy.link })).toBeInTheDocument();
    }
  });

  it("is a labelled region so assistive tech can jump to it", () => {
    renderCards();
    expect(screen.getByRole("region", { name: fr.roles.sectionLabel })).toBeInTheDocument();
  });

  it("links to the routes of the data (sign-in gate for numbers, store verification, carriers)", () => {
    renderCards();
    expect(screen.getByRole("link", { name: fr.roles.buyers.link })).toHaveAttribute(
      "href",
      `${ROLE_ROUTES.checkNumber.pathname}?next=${encodeURIComponent(ROLE_ROUTES.checkNumber.query.next)}`,
    );
    expect(screen.getByRole("link", { name: fr.roles.stores.link })).toHaveAttribute(
      "href",
      ROLE_ROUTES.storeVerification,
    );
    expect(screen.getByRole("link", { name: fr.roles.delivery.link })).toHaveAttribute(
      "href",
      ROLE_ROUTES.deliveryCompanies,
    );
  });

  it("shows the note only on the roles that declare one (the delivery card)", () => {
    renderCards();
    const notes = document.querySelectorAll('[data-slot="role-note"]');
    expect(notes).toHaveLength(ROLES.filter((role) => role.noteKey).length);
    expect(screen.getByText(fr.roles.delivery.note)).toBeInTheDocument();
  });

  it("renders the mini demos with the demo-seed facts and the drawing's chips", () => {
    renderCards();
    // Acheteurs: the WhatsApp chat and the nudging red chip.
    expect(screen.getByText(ROLE_DEMO_FACTS.buyers.chatNumber)).toBeInTheDocument();
    expect(screen.getByText(fr.roles.buyers.demo.message)).toBeInTheDocument();
    expect(screen.getByText(fr.roles.buyers.demo.nudge)).toHaveClass("tl-nudge");
    // Boutiques: order card flipping to the buyer report, "Propriétaire vérifié" chip.
    expect(screen.getByText(ROLE_DEMO_FACTS.stores.buyerNumber)).toBeInTheDocument();
    expect(screen.getByText(fr.roles.stores.demo.verified)).toBeInTheDocument();
    expect(screen.getByText("2 colis refusés · 2 boutiques différentes")).toBeInTheDocument();
    expect(screen.getByText("filigrane TL-7F3K9")).toBeInTheDocument();
    expect(document.querySelector('[data-face="report"]')).toHaveClass("tl-back");
    // Livraison: the storyline, the proof chips, the company's reply and the count chip.
    expect(screen.getByText(fr.roles.delivery.demo.count)).toBeInTheDocument();
    expect(screen.getByText(fr.roles.delivery.demo.marked)).toBeInTheDocument();
    expect(screen.getByText(fr.roles.delivery.demo.proofCalls)).toBeInTheDocument();
    expect(screen.getByText(fr.roles.delivery.demo.proofTracking)).toBeInTheDocument();
    expect(
      screen.getByText("Colis au dépôt, relivraison demain.", { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(ROLE_DEMO_FACTS.delivery.company).length).toBeGreaterThanOrEqual(2);
  });

  it("stamps every mini demo with the 'démo' tag (full numbers + a private report are illustrations)", () => {
    renderCards();
    const demos = document.querySelectorAll('[data-slot="role-demo"]');
    expect(demos).toHaveLength(ROLES.length);
    for (const demo of demos) {
      const tags = demo.querySelectorAll('[data-slot="demo-tag"]');
      expect(tags.length).toBeGreaterThanOrEqual(1);
      for (const tag of tags) expect(tag).toHaveTextContent(fr.common.demo);
    }
    // The flipping order card: one tag per face, so the marker shows whichever face is up.
    const faces = document.querySelectorAll("[data-face]");
    expect(faces).toHaveLength(2);
    for (const face of faces) expect(face.querySelector('[data-slot="demo-tag"]')).not.toBeNull();
    // The tag is part of the illustration: inside the aria-hidden tile, never announced alone.
    for (const tag of document.querySelectorAll('[data-slot="demo-tag"]')) {
      expect(tag.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it("gives the three demo tiles the drawing's fixed 156px height in the desktop row", () => {
    renderCards();
    const demos = [...document.querySelectorAll<HTMLElement>('[data-slot="role-demo"]')];
    expect(demos).toHaveLength(ROLES.length);
    // A tile that only had a minimum height would grow with its text and make the three cards
    // taller than the drawing (the grid stretches them to the tallest one).
    for (const demo of demos) {
      expect(demo.className.split(/\s+/)).toEqual(
        expect.arrayContaining([expect.stringMatching(/^(xl:)?h-\[156px\]$/)]),
      );
    }
    // Livraison: five lines in 130px of content, so the drawing's 1.3 line-height and the
    // content-box bubble limit (78% + 2 × 10px padding + 2 × 1px border) are load-bearing.
    const delivery = demos[ROLES.findIndex((role) => role.id === "delivery")]!;
    expect(delivery).toHaveClass("leading-[1.3]");
    const reply = within(delivery).getByText("Colis au dépôt, relivraison demain.", {
      exact: false,
    });
    expect(reply).toHaveClass("xl:max-w-[min(100%,calc(78%+22px))]", "xl:truncate");
  });

  it("keeps the demos out of the accessibility tree (illustrations) but keeps the links in", () => {
    renderCards();
    const demos = document.querySelectorAll('[data-slot="role-demo"]');
    expect(demos).toHaveLength(ROLES.length);
    for (const demo of demos) expect(demo).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByRole("link")).toHaveLength(ROLES.length);
  });

  it("uses the shared Card + Spotlight primitives (hover lift, cursor light, gradient hairline)", () => {
    renderCards();
    const article = screen.getAllByRole("article")[0]!;
    expect(article.dataset.slot).toBe("card");
    expect(article.className).toContain("hover:-translate-y-1.5");
    expect(article.className).toContain("backdrop-blur-[14px]");
    expect(article.className).toContain("rounded-xl");
    // the role card's 18px radius replaces the Card default (16px, `rounded-lg`)
    expect(article.className.split(/\s+/)).not.toContain("rounded-lg");
  });

  it("never uses a label word: facts only, in every language", () => {
    const forbidden = /arnaqueur|escroc|fraud|scam|voleur|نصّاب|محتال/i;
    const scan = (value: unknown): void => {
      if (typeof value === "string") expect(value).not.toMatch(forbidden);
      else if (value && typeof value === "object") Object.values(value).forEach(scan);
    };
    scan(fr.roles);
  });
});
