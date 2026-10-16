import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StoreLookup } from "@/lib/api";

import { fail, ok, REFERENCE, side } from "./fixtures";
import fr from "../../../../messages/fr.json";
import { whatsappShareHref } from "../components/ShareCard";
import { StoreReport } from "../components/StoreReport";

const calls = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), signedIn: false }));

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/check",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: { ...actual.api, POST: calls.post, GET: calls.get },
    useMe: () => ({
      me: calls.signedIn ? { nickname: "amira", verified_store: false } : null,
      isSignedIn: calls.signedIn,
      loading: false,
      error: null,
      reload: vi.fn(),
    }),
    useReference: () => ({ status: "ready", data: REFERENCE, error: null, reload: vi.fn() }),
  };
});

beforeEach(() => {
  calls.post.mockReset();
  calls.get.mockReset();
  calls.signedIn = false;
});
afterEach(cleanup);

const INPUT = "instagram.com/chic.store.demo";

function result(extra: Partial<StoreLookup> = {}): StoreLookup {
  return {
    kind: "store",
    display: INPUT,
    is_self: false,
    link_unresolved: false,
    claims_by_buyers: side({
      reviewed_total: 3,
      by_type: { paid_not_received: 2, different_product: 1 },
      by_status: { unanswered: 2, resolved_by_agreement: 1 },
      by_outcome: { refunded: 1 },
      tier: "corroborated",
    }),
    store: {
      owner_verified: true,
      verification_kind: "social",
      verified_since: "2026-02-01T10:00:00Z",
      first_seen: "2026-01-01T10:00:00Z",
      current_handle: "chic.store.demo",
      previous_handles: [],
      name_changes: 0,
      business_phone: "confirmed",
      reviewed_claims: 3,
      answered: 1,
      settled: 1,
      profile_id: "p-1",
      name: "Chic Store",
    },
    photos: { photos_indexed: 12, also_on_other_stores: 4, originals_registered: 0, examples: [] },
    commerce: {
      orders_delivered_confirmed: 4,
      distinct_buyers: 4,
      ratings: {
        count: 4,
        average: 4.6,
        averages: { matches_photos: 4.8, delivery_time: 4.5, communication: 4.7, packaging: 4.2 },
      },
    },
    claims_by_sellers: null,
    buyer_report: null,
    claims_as_delivery: null,
    delivery_agent_report: null,
    delivery_stats: null,
    reports: [],
    timeline: [],
    ...extra,
  } as unknown as StoreLookup;
}

function renderReport(r: StoreLookup, receiptOnOpen = false) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <StoreReport result={r} input={INPUT} receiptOnOpen={receiptOnOpen} />
    </NextIntlClientProvider>,
  );
}

describe("StoreReport, the drawn blocks", () => {
  it("counts by type, status and outcome: '{n} × {type}'", () => {
    calls.get.mockReturnValue(ok({ slug: "chic-store" }));
    renderReport(result());
    const counts = screen.getByTestId("report-counts");
    expect(within(counts).getAllByRole("listitem")).toHaveLength(5);
    expect(within(counts).getByText("2 × sans réponse")).toBeInTheDocument();
    expect(within(counts).getByText("1 × réglé à l'amiable")).toBeInTheDocument();
  });

  it("the store's answers, the photo summary line, 'Voir les avis' to its page", async () => {
    calls.get.mockReturnValue(ok({ slug: "chic-store" }));
    renderReport(result());
    const answers = screen.getByTestId("report-answers");
    expect(within(answers).getByText("RÉPONSES DE LA BOUTIQUE")).toBeInTheDocument();
    expect(within(answers).getByText("1/3")).toBeInTheDocument();
    expect(screen.getByTestId("photos-line")).toHaveTextContent(
      "4 photos sur 12 vues sur d'autres boutiques",
    );
    expect(await screen.findByTestId("see-reviews")).toHaveAttribute("href", "/stores/chic-store");
    expect(calls.get).toHaveBeenCalledWith("/api/v1/public/stores/by-profile/{profile_id}", {
      params: { path: { profile_id: "p-1" } },
    });
    // ratings by criterion
    expect(screen.getByText("Conforme à l'annonce")).toBeInTheDocument();
  });

  it("no page on the site: no 'Voir les avis'", async () => {
    calls.get.mockReturnValue(fail(404, "store_not_found"));
    renderReport(result());
    await waitFor(() => expect(calls.get).toHaveBeenCalled());
    expect(screen.queryByTestId("see-reviews")).not.toBeInTheDocument();
  });

  it("the share card: the facts, WhatsApp with the short link, the note", async () => {
    calls.get.mockReturnValue(ok({ slug: "chic-store" }));
    calls.post.mockReturnValue(ok({ code: "c2a8m", url: "http://127.0.0.1:3000/check/s/c2a8m" }));
    renderReport(result());
    fireEvent.click(screen.getByTestId("report-share"));
    const card = screen.getByTestId("share-card");
    expect(within(card).getByText(/jamais une preuve ni un nom de personne/)).toBeInTheDocument();
    expect(
      await within(card).findByText("127.0.0.1:3000/check/s/c2a8m · faits seulement"),
    ).toBeInTheDocument();
    const whatsapp = within(card).getByRole("link", { name: /WhatsApp/ });
    expect(whatsapp.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(whatsapp.getAttribute("href")!)).toContain("/check/s/c2a8m");
    expect(calls.post).toHaveBeenCalledWith("/api/v1/lookup/store/share", { body: { q: INPUT } });
    expect(card.textContent).toContain("3 signalements examinés · 1/3 réponses de la boutique");
  });

  it("a store with nothing public yet shares its report's address", async () => {
    calls.get.mockReturnValue(ok({ slug: "chic-store" }));
    calls.post.mockReturnValue(fail(404, "store_unknown"));
    renderReport(result());
    fireEvent.click(screen.getByTestId("report-share"));
    expect(
      await screen.findByText(/\/check\?q=instagram\.com%2Fchic\.store\.demo · faits seulement/),
    ).toBeInTheDocument();
  });

  it("the sticky bar: a claim and a proof of purchase (a guest signs in first)", () => {
    calls.get.mockReturnValue(ok({ slug: "chic-store" }));
    renderReport(result());
    const add = screen.getByTestId("add-receipt");
    expect(add).toHaveTextContent("Ajouter une preuve d'achat");
    expect(add.getAttribute("href")).toBe(
      `/sign-in?next=${encodeURIComponent(`/check?q=${encodeURIComponent(INPUT)}&receipt=1`)}`,
    );
  });

  it("signed in, '?receipt=1' opens the window over the report", async () => {
    calls.signedIn = true;
    calls.get.mockReturnValue(ok({ slug: "chic-store" }));
    renderReport(result(), true);
    expect(await screen.findByTestId("receipt-window")).toBeInTheDocument();
  });
});

describe("whatsappShareHref", () => {
  it("puts the text in the wa.me link", () => {
    expect(whatsappShareHref("a b")).toBe("https://wa.me/?text=a%20b");
  });
});
