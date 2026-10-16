import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { StoreLookup } from "@/lib/api";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { LinkUnresolved, type UnresolvedWhy } from "../components/ListingLink";
import { StoreReport } from "../components/StoreReport";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/check",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

afterEach(cleanup);

const LISTING = "https://www.tayara.tn/item/66f1a2b3c4d5e6f708192a3b/";
const SHOP = "https://www.tayara.tn/shop/3f2a9c1e-7b4d-4e8a-9c21-5d6e7f8a9b0c";

function result(extra: Partial<StoreLookup> = {}): StoreLookup {
  return {
    kind: "store",
    display: "tayara: @3f2a9c1e-7b4d-4e8a-9c21-5d6e7f8a9b0c",
    is_self: false,
    link_unresolved: false,
    unresolved: null,
    resolved_from: {
      platform: "tayara",
      listing_url: LISTING,
      seller_url: SHOP,
      seller_name: "Maison Yasmine Déco",
      found_at: "2026-10-16T10:00:00Z",
    },
    claims_by_buyers: {
      under_review: 0,
      under_review_by_type: {},
      under_final_review: 0,
      under_final_review_by_type: {},
      reviewed_total: 0,
      by_type: {},
      by_status: {},
      by_outcome: {},
      tier: "no_reports",
    },
    store: null,
    photos: null,
    commerce: null,
    claims_by_sellers: null,
    buyer_report: null,
    claims_as_delivery: null,
    delivery_agent_report: null,
    delivery_stats: null,
    reports: [],
    timeline: [],
    since_last_check: null,
    ...extra,
  } as unknown as StoreLookup;
}

function withIntl(node: React.ReactNode, locale: "fr" | "ar" | "en" = "fr", messages: object = fr) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Africa/Tunis">
      {node}
    </NextIntlClientProvider>
  );
}

describe("a listing in Vérifier", () => {
  it("says whose listing it is above the seller's report", () => {
    render(withIntl(<StoreReport result={result()} input={LISTING} />));
    const line = screen.getByTestId("report-listing");
    expect(line).toHaveTextContent("Annonce de Maison Yasmine Déco");
    expect(line).toHaveTextContent("page publique de l'annonce sur Tayara, lue le 16 octobre");
    expect(screen.getByRole("heading", { name: "Maison Yasmine Déco" })).toBeInTheDocument();
  });

  it("shows no listing line for a store's own link", () => {
    render(withIntl(<StoreReport result={result({ resolved_from: null })} input={SHOP} />));
    expect(screen.queryByTestId("report-listing")).toBeNull();
  });

  it("words why a listing was not matched, and what to paste instead", () => {
    const paste = vi.fn();
    const why: UnresolvedWhy = { reason: "not_allowed", platform: "facebook", listing: true };
    render(withIntl(<LinkUnresolved why={why} signedIn={false} onPastePage={paste} />));
    expect(screen.getByText("Cette annonce n'a pas pu être reliée à une boutique.")).toBeVisible();
    expect(screen.getByText(/Facebook n'autorise pas la lecture automatique/)).toBeVisible();
    expect(screen.getByText(/touchez le nom du vendeur/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Coller l'adresse de la page/ }));
    expect(paste).toHaveBeenCalledOnce();
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/arnaqu|escroc|fraude/);
  });

  it("keeps the short link wording when no reason is given", () => {
    render(withIntl(<LinkUnresolved why={null} signedIn onPastePage={vi.fn()} />));
    expect(
      screen.getByText("Ce lien de partage n'a pas pu être relié à une boutique."),
    ).toBeVisible();
    expect(screen.getByTestId("verify-unresolved")).toHaveAttribute("data-reason", "short_link");
  });

  it.each([
    ["ar", ar, "هذا الإعلان لم يعد موجودًا على Tayara"],
    ["en", en, "This listing no longer exists on Tayara"],
  ] as const)("words it in %s too", (locale, messages, expected) => {
    const why: UnresolvedWhy = { reason: "gone", platform: "tayara", listing: true };
    render(withIntl(<LinkUnresolved why={why} signedIn onPastePage={vi.fn()} />, locale, messages));
    expect(screen.getByText(new RegExp(expected))).toBeVisible();
  });
});
