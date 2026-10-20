import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { AuthContext, createAuthStore, type AuthStore, type AuthUser } from "@/lib/auth";

import fr from "../../../../messages/fr.json";
import type { PublicOrder, Receipt, SharedReport, TrustCard } from "../api";
import { OrderLinkScreen } from "../components/OrderLinkScreen";
import { ReceiptScreen } from "../components/ReceiptScreen";
import { SharedReportScreen } from "../components/SharedReportScreen";
import { TrustCardScreen } from "../components/TrustCardScreen";
import { VerifyEmailScreen } from "../components/VerifyEmailScreen";

const search = vi.hoisted(() => ({ current: "" }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/o/demo-tok",
    useParams: () => ({ locale: "fr" }),
    useSearchParams: () => new URLSearchParams(search.current),
    useRouter: () => ({
      push: router.push,
      replace: router.replace,
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
});

const api = vi.hoisted(() => ({
  verifyEmailLink: vi.fn(),
  resendEmailLink: vi.fn(),
  sharedReport: vi.fn(),
  trustCard: vi.fn(),
  checkTrustCard: vi.fn(),
  receipt: vi.fn(),
  publicOrder: vi.fn(),
  confirmOrder: vi.fn(),
  orderReceived: vi.fn(),
  orderNotReceived: vi.fn(),
  myOrderId: vi.fn(),
}));
vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  ...api,
}));

vi.mock("@/features/shell", () => ({
  AppPage: ({ title, children }: { title: string; children?: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

const ACCOUNT = {
  id: "5d1c0c0e-0000-4000-8000-000000000009",
  phone: "+216 •• ••• 301",
  role: "user",
  status: "active",
  display_name: "Ines",
  nickname: "ines",
  full_name: null,
  email: null,
  email_verified: false,
  account_type: null,
  has_password: false,
  language: "fr",
  verified_store: false,
  represented_carriers: [],
  unread_notifications: 0,
  preferences: { personalization: true },
} as unknown as AuthUser;

function signedOut(): AuthStore {
  const store = createAuthStore({ channel: false });
  store.markSignedOut();
  return store;
}

function signedIn(): AuthStore {
  const store = createAuthStore({ channel: false });
  store.setSession({ accessToken: "token", user: ACCOUNT });
  return store;
}

function renderWith(node: ReactNode, store: AuthStore = signedOut()) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <AuthContext.Provider value={store}>{node}</AuthContext.Provider>
    </NextIntlClientProvider>,
  );
}

const err = (status: number, code: string) => new ApiError({ status, code, message: code });

const STORE = {
  platform: "instagram",
  handle: "chic.store.demo",
  url: "https://instagram.com/chic.store.demo",
};

function anOrder(o: Partial<PublicOrder> = {}): PublicOrder {
  return {
    reference: "ORD-7Q2K9P",
    store: STORE,
    items: [{ name: "Robe longue", size: "M", color: "noir", qty: 1, unit_price: "89.000" }],
    total: "89.000",
    currency: "TND",
    payment_method: "cod",
    delivery_company: "ColisExpress",
    status: "pending_confirmation",
    buyer_confirmed: false,
    buyer_answer: null,
    delivered: false,
    rated: false,
    ...o,
  };
}

beforeEach(() => {
  search.current = "";
  api.myOrderId.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the order link /o/<token>", () => {
  it("shows the order as the link has it, never the buyer, and sends a guest to the sign-in", async () => {
    api.publicOrder.mockResolvedValue(anOrder());
    renderWith(<OrderLinkScreen token="demo-tok" />);
    expect(await screen.findByText("Commande ORD-7Q2K9P")).toBeInTheDocument();
    expect(screen.getByText("@chic.store.demo")).toBeInTheDocument();
    expect(screen.getByText("Robe longue")).toBeInTheDocument();
    expect(screen.getByTestId("order-total")).toHaveTextContent("89 DT");
    expect(screen.getByTestId("order-status")).toHaveTextContent("En attente de confirmation");
    expect(screen.getByTestId("order-sign-in-note")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("order-move-confirm"));
    expect(router.push).toHaveBeenCalledWith(
      `/sign-in?next=${encodeURIComponent("/o/demo-tok?do=confirm")}`,
    );
    expect(api.confirmOrder).not.toHaveBeenCalled();
  });

  it("makes the move clicked before the sign-in once, on the way back", async () => {
    search.current = "do=confirm";
    api.publicOrder.mockResolvedValue(anOrder());
    api.confirmOrder.mockResolvedValue(anOrder({ status: "confirmed", buyer_confirmed: true }));
    renderWith(<OrderLinkScreen token="demo-tok" />, signedIn());
    expect(await screen.findByTestId("order-done-confirm")).toHaveTextContent(
      "Commande confirmée. La boutique le voit.",
    );
    expect(api.confirmOrder).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith("/o/demo-tok");
    expect(screen.queryByTestId("order-move-confirm")).not.toBeInTheDocument();
  });

  it("says when the account is not the order's number, and offers another sign-in", async () => {
    api.publicOrder.mockResolvedValue(anOrder({ status: "shipped", buyer_confirmed: true }));
    api.orderReceived.mockRejectedValue(err(403, "not_the_buyer"));
    renderWith(<OrderLinkScreen token="demo-tok" />, signedIn());
    fireEvent.click(await screen.findByTestId("order-move-received"));
    expect(await screen.findByTestId("order-error-not_the_buyer")).toHaveTextContent(
      "Connectez-vous avec le numéro qui a reçu ce lien",
    );
    expect(screen.getByTestId("order-switch")).toBeInTheDocument();
  });

  it("opens the claim started from the order after 'pas reçue'", async () => {
    api.publicOrder.mockResolvedValue(anOrder({ status: "delivered", buyer_confirmed: true }));
    api.orderNotReceived.mockResolvedValue({
      order: anOrder({ status: "delivered", buyer_confirmed: true, buyer_answer: "not_received" }),
      claim_draft: { order_id: "11111111-2222-4333-8444-555555555555" },
    });
    renderWith(<OrderLinkScreen token="demo-tok" />, signedIn());
    fireEvent.click(await screen.findByTestId("order-move-not_received"));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        "/disputes/new?order=11111111-2222-4333-8444-555555555555&about=store",
      ),
    );
  });

  it("offers the review on the order's page once received", async () => {
    api.publicOrder.mockResolvedValue(
      anOrder({
        status: "delivered",
        buyer_confirmed: true,
        buyer_answer: "received",
        delivered: true,
      }),
    );
    api.myOrderId.mockResolvedValue("order-9");
    renderWith(<OrderLinkScreen token="demo-tok" />, signedIn());
    const review = await screen.findByTestId("order-review");
    await waitFor(() =>
      expect(review.querySelector("a")).toHaveAttribute("href", "/orders/order-9"),
    );
    expect(api.myOrderId).toHaveBeenCalledWith("ORD-7Q2K9P", expect.anything());
  });

  it("says a dead link no longer works", async () => {
    api.publicOrder.mockRejectedValue(err(404, "not_found"));
    renderWith(<OrderLinkScreen token="nope" />);
    expect(await screen.findByTestId("link-gone")).toHaveTextContent("Ce lien ne marche plus");
  });
});

describe("the receipt check /r/<number>", () => {
  it("shows a real receipt without the buyer", async () => {
    const r: Receipt = {
      valid: true,
      receipt_number: "TL-2026-000123",
      store: STORE,
      issued_at: "2026-09-20T10:00:00Z",
      total: "120.500",
      items: 2,
      order_status: "delivered",
    };
    api.receipt.mockResolvedValue(r);
    renderWith(<ReceiptScreen number="TL-2026-000123" />);
    expect(await screen.findByText("Reçu n° TL-2026-000123")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-total")).toHaveTextContent("120,5 DT");
    expect(screen.getByText("2 articles")).toBeInTheDocument();
    expect(screen.getByText("Livrée")).toBeInTheDocument();
    expect(screen.getByText("Ce reçu existe dans le registre de TrustLinkTN.")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-valid")).toHaveTextContent(
      "@chic.store.demo · Émis le 20 septembre 2026",
    );
    expect(
      screen.getByText("Comparez le montant et la boutique avec ce qu'on vous a envoyé."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("receipt-store")).toHaveAttribute(
      "href",
      `/check?q=${encodeURIComponent(STORE.url)}`,
    );
  });

  it("says when no receipt has this number", async () => {
    api.receipt.mockResolvedValue({ valid: false, receipt_number: "FAKE-1" });
    renderWith(<ReceiptScreen number="FAKE-1" />);
    expect(await screen.findByText("Aucun reçu avec ce numéro")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-invalid")).toHaveTextContent("Numéro lu : FAKE-1");
  });
});

function aCard(c: Partial<TrustCard> = {}): TrustCard {
  return {
    store: STORE,
    badge: "owner verified",
    verification_kind: "social",
    verified_since: "2026-03-01T10:00:00Z",
    verified_until: "2026-12-01T10:00:00Z",
    business_phone: "+216 98 100 200",
    other_stores: [],
    name_changes: 0,
    claims_by_buyers: {
      under_review: 0,
      under_review_by_type: {},
      under_final_review: 0,
      under_final_review_by_type: {},
      reviewed_total: 1,
      by_type: {},
      by_status: { resolved_by_agreement: 1 },
      by_outcome: {},
      tier: "resolved",
    },
    photos: { photos_indexed: 6, also_on_other_stores: 0, originals_registered: 4, examples: [] },
    commerce: {
      orders_delivered_confirmed: 4,
      distinct_buyers: 4,
      ratings: { count: 4, averages: null, average: 4.6 },
    },
    recent_ratings: [],
    views: 12,
    generated_at: "2026-10-16T09:30:00Z",
    url: "http://127.0.0.1:3000/c/chic",
    story_url: "/api/v1/public/cards/chic/story.png",
    ...c,
  } as TrustCard;
}

describe("the trust card /c/<slug>", () => {
  it("shows live facts, the tier and never a score", async () => {
    api.trustCard.mockResolvedValue(aCard());
    renderWith(<TrustCardScreen slug="chic" />);
    expect(await screen.findByTestId("card-sheet")).toBeInTheDocument();
    expect(screen.getByTestId("card-phone")).toHaveTextContent("+216 98 100 200");
    const strip = screen.getByTestId("card-claims");
    expect(strip).toHaveTextContent("Vérifiée depuis");
    expect(strip).toHaveTextContent("Signalements des acheteurs1Examinés par un modérateur");
    expect(strip).toHaveTextContent("En examen0");
    expect(screen.getByTestId("link-tier")).toHaveTextContent("Réglés à l'amiable1sur 1 examiné");
    expect(screen.getAllByText("@chic.store.demo")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("@chic.store.demo");
    expect(screen.getByTestId("verified-tag")).toHaveTextContent("Vérifiée");
    expect(document.body.textContent?.match(/à chaque visite/g)).toHaveLength(1);
    expect(screen.getByTestId("card-views")).toHaveTextContent("12 vues");
    expect(screen.getByTestId("card-qr")).toHaveAttribute(
      "src",
      "/api/v1/public/cards/chic/qr.png",
    );
    expect(screen.getByTestId("card-story")).toHaveAttribute(
      "href",
      "/api/v1/public/cards/chic/story.png",
    );
    expect(document.body.textContent).not.toMatch(/certifi/i);
    expect(api.trustCard).toHaveBeenCalledTimes(1);
  });

  it("answers the check with match / no match, never the number", async () => {
    api.trustCard.mockResolvedValue(aCard());
    api.checkTrustCard
      .mockResolvedValueOnce({ match: false })
      .mockResolvedValueOnce({ match: true });
    renderWith(<TrustCardScreen slug="chic" />);
    const input = await screen.findByTestId("card-check-input");
    fireEvent.change(input, { target: { value: "50 610 201" } });
    fireEvent.click(screen.getByTestId("card-check-go"));
    expect(await screen.findByTestId("card-check-noMatch")).toBeInTheDocument();
    expect(api.checkTrustCard).toHaveBeenLastCalledWith("chic", "50 610 201");
    fireEvent.change(input, { target: { value: "98 100 200" } });
    fireEvent.click(screen.getByTestId("card-check-go"));
    expect(await screen.findByTestId("card-check-match")).toBeInTheDocument();
  });

  it("says when a page only has a name like the store's", async () => {
    api.trustCard.mockResolvedValue(aCard());
    api.checkTrustCard.mockResolvedValueOnce({
      match: false,
      lookalike: {
        platform: "instagram",
        handle: "chic.store.demo",
        name: null,
        verification_kind: "social",
        store_slug: "chic-store",
        url: "https://www.instagram.com/chic.store.demo/",
      },
    });
    renderWith(<TrustCardScreen slug="chic" />);
    const input = await screen.findByTestId("card-check-input");
    fireEvent.change(input, { target: { value: "instagram.com/chic.store.demo.tn" } });
    fireEvent.click(screen.getByTestId("card-check-go"));
    expect(await screen.findByTestId("card-check-lookalike")).toHaveTextContent(
      "Cette page n'est pas reliée à @chic.store.demo (Vérifiée). Les noms se ressemblent.",
    );
    fireEvent.change(input, { target: { value: "instagram.com/other" } });
    expect(screen.queryByTestId("card-check-lookalike")).toBeNull();
  });

  it("says a revoked or lapsed card is no longer active", async () => {
    api.trustCard.mockRejectedValue(err(404, "not_found"));
    renderWith(<TrustCardScreen slug="gone" />);
    expect(await screen.findByTestId("link-gone")).toHaveTextContent(
      "Cette carte n'est plus active",
    );
  });
});

describe("the shared report /check/s/<code>", () => {
  it("shows the neutral preview and the full report's link", async () => {
    const report: SharedReport = {
      store: {
        profile_id: null,
        name: "Chic Store",
        url: STORE.url,
        platform: "instagram",
        handle: "chic.store.demo",
        verified: true,
        verification_kind: "social",
      },
      tier: "resolved",
      counts: { public_disputes: 1, resolved: 1, unanswered: 0, confirmed_orders: 4 },
      as_of: "2026-10-16T09:30:00Z",
    };
    api.sharedReport.mockResolvedValue(report);
    renderWith(<SharedReportScreen code="abcd2345" />);
    expect(await screen.findByTestId("shared-count-confirmed_orders")).toHaveTextContent("4");
    expect(screen.getByTestId("verified-tag")).toHaveTextContent("Vérifiée");
    expect(screen.getByTestId("shared-full")).toHaveAttribute(
      "href",
      `/check?q=${encodeURIComponent(STORE.url)}`,
    );
  });

  it("words the rate limit", async () => {
    api.sharedReport.mockRejectedValue(err(429, "rate_limited"));
    renderWith(<SharedReportScreen code="abcd2345" />);
    expect(await screen.findByTestId("link-rate_limited")).toHaveTextContent(
      "Trop d'ouvertures depuis votre connexion",
    );
  });
});

describe("the e-mail link /verify-email?token=", () => {
  it("posts the token once and says when the store is now verified here", async () => {
    search.current = "token=abcdefghijklmnopqrstuvwxyz";
    api.verifyEmailLink.mockResolvedValue({ verified: true, native_store_verified: true });
    renderWith(<VerifyEmailScreen />, signedIn());
    expect(await screen.findByTestId("email-confirmed")).toBeInTheDocument();
    expect(screen.getByTestId("email-store-verified")).toHaveTextContent(
      "Votre boutique est « Vérifiée sur TrustLinkTN »",
    );
    expect(screen.getByRole("link", { name: "Continuer la mise en route" })).toHaveAttribute(
      "href",
      "/setup",
    );
    expect(api.verifyEmailLink).toHaveBeenCalledTimes(1);
    expect(api.verifyEmailLink).toHaveBeenCalledWith("abcdefghijklmnopqrstuvwxyz");
  });

  it("offers a new link to a signed-in account when the link no longer works", async () => {
    search.current = "token=abcdefghijklmnopqrstuvwxyz";
    api.verifyEmailLink.mockRejectedValue(err(400, "email_token_invalid"));
    api.resendEmailLink.mockResolvedValue({ sent: true });
    renderWith(<VerifyEmailScreen />, signedIn());
    expect(await screen.findByText("Ce lien ne marche plus")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByTestId("email-resend"));
    });
    expect(await screen.findByTestId("email-sent")).toBeInTheDocument();
  });

  it("sends a guest to the sign-in, and says a cut link is incomplete", async () => {
    renderWith(<VerifyEmailScreen />);
    expect(screen.getByText("Ce lien est incomplet")).toBeInTheDocument();
    expect(screen.getByTestId("email-sign-in")).toHaveAttribute(
      "href",
      `/sign-in?next=${encodeURIComponent("/verify-email")}`,
    );
    expect(api.verifyEmailLink).not.toHaveBeenCalled();
  });
});
