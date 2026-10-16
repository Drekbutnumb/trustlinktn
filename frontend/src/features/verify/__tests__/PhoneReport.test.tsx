import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PhoneLookup } from "@/lib/api";

import { phoneResult, REFERENCE, side } from "./fixtures";
import fr from "../../../../messages/fr.json";
import { PhoneReport } from "../components/PhoneReport";

const me = vi.hoisted(() => ({ value: { nickname: "chic_owner", verified_store: true } }));

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/check",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  useMe: () => ({ me: me.value, isSignedIn: true, loading: false, error: null, reload: vi.fn() }),
  useReference: () => ({ status: "ready", data: REFERENCE, error: null, reload: vi.fn() }),
}));

afterEach(cleanup);

function renderReport(r: PhoneLookup) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <PhoneReport result={r} />
    </NextIntlClientProvider>,
  );
}

const ITEMS = Array.from({ length: 8 }, (_, i) => ({
  month: `2026-0${(i % 8) + 1}`,
  type: i === 0 ? "unclassified" : "refused_parcel",
  status: i === 0 ? "unanswered" : "resolved_by_agreement",
  outcome: i === 0 ? null : "refunded",
  buyer_replied: i !== 0,
}));

describe("PhoneReport", () => {
  it("a verified store gets the buyer report: tiles, rows, the watermark over it", () => {
    me.value = { nickname: "chic_owner", verified_store: true };
    renderReport(
      phoneResult({
        buyer_report: {
          reported: true,
          total: 8,
          distinct_stores: 2,
          items: ITEMS,
          tier: "corroborated",
          orders_delivered_confirmed: 3,
          stores_delivered: 2,
          watermark: "7F3K9A1B",
        },
      }),
    );
    const block = screen.getByTestId("buyer-report");
    // the buyer report leads with its own tier; the empty "as a seller" side is not shown
    expect(within(block).getByTestId("buyer-report-tier")).toHaveTextContent("Corroborés");
    expect(screen.queryByTestId("seller-side")).not.toBeInTheDocument();
    expect(screen.queryByText("Aucun signalement")).not.toBeInTheDocument();
    expect(within(block).getByText("boutiques différentes")).toBeInTheDocument();
    expect(within(block).getByText("dernier mois")).toBeInTheDocument();
    // six rows, then "Tout afficher"
    expect(within(block).getAllByTestId("private-row")).toHaveLength(6);
    fireEvent.click(within(block).getByRole("button", { name: "Tout afficher (8)" }));
    expect(within(block).getAllByTestId("private-row")).toHaveLength(8);
    // each row says its state once: "sans réponse" is not followed by "pas de réponse"
    const rows = within(block)
      .getAllByTestId("private-row")
      .map((r) => r.textContent ?? "");
    expect(rows.some((r) => r.includes("sans réponse"))).toBe(true);
    expect(rows.join(" ")).not.toMatch(/pas de réponse de l'acheteur/);
    expect(rows.some((r) => r.includes("l'acheteur a répondu"))).toBe(true);
    expect(within(block).getByText("Type pas encore classé")).toBeInTheDocument();
    // the code of this lookup and the reader's name, repeated over the report
    const mark = screen.getByTestId("watermark");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark.textContent).toContain("7F3K9A1B · @chic_owner");
    expect(screen.getByRole("link", { name: "Signaler cet acheteur" })).toHaveAttribute(
      "href",
      "/disputes/new?about=buyer",
    );
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/arnaqu|escroc|fraude/);
  });

  it("a delivery agent's report, for a verified store", () => {
    me.value = { nickname: "chic_owner", verified_store: true };
    renderReport(
      phoneResult({
        delivery_agent_report: {
          reported: true,
          total: 2,
          distinct_reporters: 2,
          items: [
            {
              month: "2026-08",
              type: "cod_not_remitted",
              status: "unanswered",
              outcome: null,
              agent_replied: false,
            },
            {
              month: "2026-07",
              type: "cod_not_remitted",
              status: "disputed",
              outcome: null,
              agent_replied: true,
            },
          ],
          tier: "multiple_reports",
          watermark: "AB12CD34",
        },
      }),
    );
    const block = screen.getByTestId("agent-report");
    expect(within(block).getAllByTestId("private-row")).toHaveLength(2);
    expect(within(block).getByTestId("agent-report-tier")).toHaveTextContent(
      "Plusieurs signalements",
    );
    expect(screen.getByRole("link", { name: "Signaler ce livreur" })).toHaveAttribute(
      "href",
      "/disputes/new?about=company",
    );
  });

  it("an agent's number read by a store: no empty buyer report, the agent report leads", () => {
    me.value = { nickname: "chic_owner", verified_store: true };
    renderReport(
      phoneResult({
        buyer_report: {
          reported: false,
          total: 0,
          distinct_stores: 0,
          items: [],
          tier: "no_reports",
          orders_delivered_confirmed: 0,
          stores_delivered: 0,
          watermark: "C20B4E37",
        },
        delivery_agent_report: {
          reported: true,
          total: 1,
          distinct_reporters: 1,
          items: [
            {
              month: "2026-10",
              type: "failed_delivery",
              status: "awaiting_response",
              outcome: null,
              agent_replied: false,
            },
          ],
          tier: "single_report",
          watermark: "C20B4E37",
        },
      }),
    );
    expect(screen.queryByTestId("buyer-report")).not.toBeInTheDocument();
    expect(screen.getByTestId("agent-report")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Signaler cet acheteur" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Signaler ce livreur" })).toBeInTheDocument();
  });

  it("a store reading a number also reported as a seller: both, each with its heading", () => {
    me.value = { nickname: "chic_owner", verified_store: true };
    renderReport(
      phoneResult({
        claims_by_buyers: side({ reviewed_total: 1, tier: "single_report" }),
        buyer_report: {
          reported: false,
          total: 0,
          distinct_stores: 0,
          items: [],
          tier: "no_reports",
          orders_delivered_confirmed: 1,
          stores_delivered: 1,
          watermark: "AA11BB22",
        },
      }),
    );
    const seller = screen.getByTestId("seller-side");
    expect(within(seller).getByText("SIGNALÉ PAR DES ACHETEURS")).toBeInTheDocument();
    expect(within(seller).getByText(/^1 examiné · 0 sous examen$/)).toBeInTheDocument();
    expect(screen.getByTestId("buyer-report")).toBeInTheDocument();
  });

  it("a buyer checking a number: counts and types only, no watermark, 'Déposer une réclamation'", () => {
    me.value = { nickname: "amira", verified_store: false };
    renderReport(
      phoneResult({
        claims_by_buyers: side({
          reviewed_total: 2,
          by_type: { paid_not_received: 2 },
          tier: "single_report",
        }),
      }),
    );
    expect(screen.queryByTestId("watermark")).not.toBeInTheDocument();
    expect(screen.queryByTestId("buyer-report")).not.toBeInTheDocument();
    expect(screen.getByText(/^2 × /)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Déposer une réclamation" })).toHaveAttribute(
      "href",
      "/disputes/new?about=number",
    );
  });

  it("one's own number: every side on file, no claim to file against oneself", () => {
    me.value = { nickname: "amira", verified_store: false };
    renderReport(
      phoneResult({
        is_self: true,
        claims_by_sellers: side({ reviewed_total: 1 }),
        claims_as_delivery: side(),
      }),
    );
    const own = screen.getByTestId("own-number");
    expect(within(own).getByText("Signalé par des boutiques")).toBeInTheDocument();
    expect(within(own).getByText("Signalé comme livreur")).toBeInTheDocument();
    expect(within(own).getByRole("link", { name: /Répondre dans Mes litiges/ })).toHaveAttribute(
      "href",
      "/disputes",
    );
    expect(screen.queryByTestId("phone-actions")).not.toBeInTheDocument();
  });
});
