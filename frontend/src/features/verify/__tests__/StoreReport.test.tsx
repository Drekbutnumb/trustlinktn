import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { StoreLookup } from "@/lib/api";

import fr from "../../../../messages/fr.json";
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

function result(extra: Partial<StoreLookup> = {}): StoreLookup {
  return {
    kind: "store",
    display: "tiktok.com/@bestdeals.tn.demo",
    is_self: false,
    link_unresolved: false,
    claims_by_buyers: {
      under_review: 1,
      under_review_by_type: {},
      under_final_review: 0,
      under_final_review_by_type: {},
      reviewed_total: 3,
      by_type: { paid_not_received: 2 },
      by_status: {},
      by_outcome: {},
      tier: "corroborated",
    },
    store: {
      owner_verified: false,
      verification_kind: null,
      verified_since: null,
      first_seen: "2026-03-01T10:00:00Z",
      current_handle: "bestdeals.tn.demo",
      previous_handles: ["promo.deals.tn"],
      name_changes: 1,
      business_phone: null,
      reviewed_claims: 3,
      answered: 0,
      settled: 0,
    },
    photos: {
      photos_indexed: 6,
      also_on_other_stores: 4,
      originals_registered: 0,
      examples: [],
    },
    commerce: null,
    claims_by_sellers: null,
    buyer_report: null,
    claims_as_delivery: null,
    delivery_agent_report: null,
    delivery_stats: null,
    ...extra,
  } as unknown as StoreLookup;
}

function renderReport(r: StoreLookup) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <StoreReport result={r} input="tiktok.com/@bestdeals.tn.demo" />
    </NextIntlClientProvider>,
  );
}

describe("StoreReport", () => {
  it("says the facts in short and the evidence state, never a label", () => {
    renderReport(result());
    expect(screen.getByText("3 signalements examinés, 1 sous examen")).toBeInTheDocument();
    expect(screen.getByText("Propriétaire non vérifié")).toBeInTheDocument();
    expect(screen.getByText("4 photos vues sur d'autres boutiques")).toBeInTheDocument();
    expect(screen.getByTestId("report-tier")).toHaveTextContent("Corroborés");
    expect(screen.getByText("@promo.deals.tn")).toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/arnaqu|escroc|fraude/);
  });

  it("names the verified store a lookalike page is not linked to, as a fact", () => {
    renderReport(
      result({
        lookalikes: [
          {
            platform: "instagram",
            handle: "chic.store.demo",
            name: "Chic Store",
            verification_kind: "social",
            store_slug: "chic-store",
            url: "https://www.instagram.com/chic.store.demo/",
          },
        ],
      }),
    );
    const band = screen.getByTestId("report-lookalike");
    expect(band).toHaveTextContent(
      "Cette page n'est pas reliée à @chic.store.demo (Vérifiée). Les noms se ressemblent.",
    );
    expect(screen.getByRole("link", { name: /Voir la boutique vérifiée/ })).toHaveAttribute(
      "href",
      "/stores/chic-store",
    );
    expect(band.textContent?.toLowerCase()).not.toMatch(/faux|fake|imposteur|arnaqu/);
  });

  it("shows no lookalike band without a close verified name", () => {
    renderReport(result({ lookalikes: [] }));
    expect(screen.queryByTestId("report-lookalike")).toBeNull();
  });

  it("explains the level on demand", () => {
    renderReport(result());
    fireEvent.click(screen.getByRole("button", { name: "Pourquoi ce niveau" }));
    expect(screen.getByText("RÈGLE")).toBeInTheDocument();
    expect(screen.getByText(/Au moins trois acheteurs indépendants/)).toBeInTheDocument();
  });

  it("an unknown store: no report on file, which doesn't mean risk-free", () => {
    renderReport(
      result({
        claims_by_buyers: {
          ...result().claims_by_buyers,
          reviewed_total: 0,
          under_review: 0,
          tier: "no_reports",
        },
      }),
    );
    expect(screen.getByText(/Aucun signalement enregistré/)).toBeInTheDocument();
    expect(screen.getByText(/Aucun signalement pour cette page/)).toBeInTheDocument();
  });

  it("a store whose only claim is in final review: the first line says so, never 'aucun signalement'", () => {
    renderReport(
      result({
        claims_by_buyers: {
          ...result().claims_by_buyers,
          reviewed_total: 0,
          under_review: 0,
          under_final_review: 1,
          tier: "under_final_review",
        },
      }),
    );
    expect(
      screen.getByText(
        "Pas encore de signalement examiné : 1 signalement attend un modérateur (1 publié, en revue finale).",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Aucun signalement enregistré/)).not.toBeInTheDocument();
  });
});
