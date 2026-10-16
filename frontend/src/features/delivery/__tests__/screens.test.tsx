/**
 * The delivery companies page against a mocked API: a company's card and its page say the same
 * counts (the tier's name, which counts open reports of independent buyers only, is never printed
 * beside them), and a company with nothing on record says it once. Words are the French messages.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import fr from "../../../../messages/fr.json";
import type { Company, CompanyClaims, CompanyLookup, CompanyStats } from "../api";
import { CompanyList } from "../components/CompanyList";
import { CompanyView } from "../components/CompanyView";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/delivery",
    useParams: () => ({ locale: "fr" }),
    useSearchParams: () => new URLSearchParams(""),
    useRouter: () => ({
      push: vi.fn(),
      replace: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
});

const api = vi.hoisted(() => ({
  listCompanies: vi.fn(),
  lookupCompany: vi.fn(),
  listCompanyDisputes: vi.fn(),
}));
vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  ...api,
}));

function renderWith(node: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      {node}
    </NextIntlClientProvider>,
  );
}

/** ColisExpress in the demo: two claims reviewed (one settled, one open), so the tier is one. */
const CLAIMS: CompanyClaims = {
  under_review: 0,
  under_review_by_type: {},
  under_final_review: 0,
  under_final_review_by_type: {},
  reviewed_total: 2,
  by_type: { cod_not_remitted: 2 },
  by_status: { resolved_by_agreement: 1, awaiting_response: 1 },
  by_outcome: {},
  tier: "single_report",
};

const STATS: CompanyStats = {
  orders: 41,
  delivered: 39,
  refused: 0,
  returned: 1,
  delivered_rate: 0.975,
  avg_days_to_deliver: 3,
  enough_data: true,
};

const NONE: CompanyClaims = {
  ...CLAIMS,
  reviewed_total: 0,
  by_type: {},
  by_status: {},
  tier: "no_reports",
};
const FEW: CompanyStats = {
  ...STATS,
  delivered_rate: null,
  avg_days_to_deliver: null,
  enough_data: false,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the list /delivery", () => {
  it("puts the claims' counts in the pill, never the tier's name beside them", async () => {
    const companies: Company[] = [
      { code: "colisexpress", name: "ColisExpress", website: null, claims: CLAIMS, stats: STATS },
      { code: "rapid", name: "Rapid Poste", website: null, claims: NONE, stats: FEW },
    ];
    api.listCompanies.mockResolvedValue(companies);
    const { container } = renderWith(<CompanyList />);
    await screen.findByTestId("delivery-companies");

    const colis = container.querySelector<HTMLElement>('[data-company="colisexpress"]')!;
    expect(within(colis).getByTestId("delivery-claims-pill")).toHaveTextContent(
      "2 signalements examinés par un modérateur · aucun en examen",
    );
    expect(colis).not.toHaveTextContent("Un signalement");
    expect(within(colis).getByText("Taux de livraison")).toBeInTheDocument();

    // nothing on record: the pill says it once, and too few orders is one line
    const rapid = container.querySelector<HTMLElement>('[data-company="rapid"]')!;
    expect(within(rapid).getByTestId("delivery-claims-pill")).toHaveTextContent(
      "Aucun signalement",
    );
    expect(rapid).not.toHaveTextContent("sur le dossier");
    expect(within(rapid).getByTestId("delivery-few-data")).toHaveTextContent(
      "Pas assez de données pour l'instant.",
    );
  });
});

describe("one company /delivery?company=<code>", () => {
  it("shows the same counts as its card, then by type and by state", async () => {
    const facts = {
      kind: "carrier",
      display: "ColisExpress",
      claims_by_buyers: NONE,
      claims_as_delivery: CLAIMS,
      delivery_stats: STATS,
      link_unresolved: false,
      is_self: false,
      reports: [],
      timeline: [],
    } as unknown as CompanyLookup;
    api.lookupCompany.mockResolvedValue(facts);
    api.listCompanyDisputes.mockResolvedValue({ items: [], next_cursor: null });
    renderWith(<CompanyView code="colisexpress" />);

    const view = await screen.findByTestId("delivery-company");
    expect(within(view).getByRole("heading", { level: 1 })).toHaveTextContent("ColisExpress");
    const counts = within(view).getByTestId("delivery-claims-counts");
    expect(counts).toHaveTextContent("Examinés par un modérateur2");
    expect(counts).toHaveTextContent("En examen0");
    expect(view).not.toHaveTextContent("Un signalement");
    expect(within(view).getByText("Par état")).toBeInTheDocument();
    expect(within(view).getByText("Résolu par accord des deux parties")).toBeInTheDocument();
    expect(within(view).getByRole("heading", { name: "Signalements" })).toBeInTheDocument();
    expect(within(view).getByRole("heading", { name: "Livraisons" })).toBeInTheDocument();
    expect(within(view).getByText(/^98\s%$/)).toBeInTheDocument();
  });

  it("says once when nothing is on record", async () => {
    api.lookupCompany.mockResolvedValue({
      kind: "carrier",
      display: "Rapid Poste",
      claims_as_delivery: NONE,
      delivery_stats: FEW,
    } as unknown as CompanyLookup);
    api.listCompanyDisputes.mockResolvedValue({ items: [], next_cursor: null });
    renderWith(<CompanyView code="rapid" />);
    const view = await screen.findByTestId("delivery-company");
    expect(
      within(view).getByText("Aucun signalement sur le dossier pour l'instant."),
    ).toBeInTheDocument();
    expect(within(view).queryByTestId("delivery-claims-counts")).not.toBeInTheDocument();
  });
});
