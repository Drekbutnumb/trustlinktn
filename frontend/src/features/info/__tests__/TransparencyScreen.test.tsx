import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Impact } from "@/lib/impact";

import fr from "../../../../messages/fr.json";
import { getTransparency } from "../api";
import { TransparencyScreen } from "../components/TransparencyScreen";

vi.mock("../api", () => ({ getTransparency: vi.fn() }));
vi.mock("@/features/shell", () => ({
  AppPage: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/transparency",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

afterEach(cleanup);

const PUBLIC: Impact = {
  since: null,
  until: "2026-10-19",
  min_count: 5,
  claims_filed: 24,
  answers: { asked: 20, answered: null, answered_in_time: 0, median_hours: null, timed: null },
  outcomes: [
    {
      type: "different_product",
      total: 6,
      resolved: 5,
      unanswered: null,
      contested: 0,
      dismissed: 0,
    },
  ],
  appeals: { filed: null, decided: 0, overturned: 0, upheld: 0 },
  fast_track: { fast_tracked: 5, confirmed: 0, pulled_back: 0, waiting: 5 },
  public_path: {
    published_unverified: null,
    then_verified: 0,
    pulled_back: 0,
    still_unverified: null,
  },
  abuse: {
    label_words_refused: 25,
    numbers_refused: 11,
    refused_in_messages: 8,
    reused_files: 0,
    edit_signs: null,
    strikes: 0,
    strike_restrictions: 0,
    lookalike_checks: 8,
    pay_first_warnings: null,
  },
  lookups: { store_lookups: 43, orders: 55, checked_before: 41 },
  computed_at: "2026-10-19T19:24:52Z",
};

function renderPage() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <TransparencyScreen />
    </NextIntlClientProvider>,
  );
}

describe("TransparencyScreen", () => {
  it("shows counts only, small ones as 'moins de 5', and how each is measured", async () => {
    vi.mocked(getTransparency).mockResolvedValue(PUBLIC);
    renderPage();
    expect(await screen.findByText("24 réclamations déposées")).toBeInTheDocument();
    const answered = document.querySelector('[data-group="answers"] [data-tile="answered"]');
    expect(answered).toHaveTextContent("moins de 5");
    const before = document.querySelector('[data-group="lookups"] [data-tile="checkedBefore"]');
    expect(before).toHaveTextContent("41");
    expect(before).toHaveTextContent("soit 75 %");
    expect(screen.getByTestId("transparency-measured")).toHaveTextContent("pas un impact réel");
    expect(document.querySelector('[data-row="different_product"]')).toHaveTextContent(
      "moins de 5",
    );
    expect(screen.getByText(/pour que personne ne puisse être reconnu/)).toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toMatch(
      /arnaqu|escroc|fraude|classement des/,
    );
  });

  it("offers to try again when the numbers do not load", async () => {
    vi.mocked(getTransparency).mockRejectedValue(new Error("down"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Les chiffres n'ont pas pu être chargés.",
    );
  });
});
