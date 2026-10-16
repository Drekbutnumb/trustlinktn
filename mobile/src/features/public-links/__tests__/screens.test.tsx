/**
 * The link screens against a mocked API (the website's screens.test.tsx, on the phone): the order
 * link (guest -> sign-in with ?do=, the move made once on return, not_the_buyer and its switch,
 * the claim opened after "pas reçue", the review link, the dead link), the trust card (facts, the
 * check's answers, the card gone), the receipt (valid / unknown), the shared report (counts, the
 * rate limit) and the e-mail link (sent once, the store verified, a dead link for a guest).
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { ApiError, logout } from "@/lib/api";
import { AuthContext } from "@/lib/auth/store";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { OrderLinkScreen } from "../components/OrderLinkScreen";
import { ReceiptScreen } from "../components/ReceiptScreen";
import { SharedReportScreen } from "../components/SharedReportScreen";
import { TrustCardScreen } from "../components/TrustCardScreen";
import { VerifyEmailScreen } from "../components/VerifyEmailScreen";
import * as linkApi from "../web/api";

const mockParams: Record<string, string | undefined> = {};

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    setParams: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  // less motion: the seal stays still (no endless animation loop in the test run)
  getItem: (key: string) => (key === "tl_locale" ? "fr" : key === "tl_reduced_motion" ? "1" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("@/lib/lookups", () => ({
  useLookupWords: () => ({ named: (_list: string, code: string | null) => code ?? "" }),
}));

// The app-wide session store without its cross-tab channel: a BroadcastChannel left open would
// keep Jest from exiting (the screens take their own store through AuthContext below).
jest.mock("@/lib/auth/session", () => {
  const actual = jest.requireActual<typeof import("@/lib/auth/session")>("@/lib/auth/session");
  return { ...actual, authStore: actual.createAuthStore({ channel: false }) };
});

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, logout: jest.fn(() => Promise.resolve()) };
});

jest.mock("expo-clipboard", () => ({ getStringAsync: jest.fn(() => Promise.resolve("")) }));

jest.mock("../web/api", () => ({
  verifyEmailLink: jest.fn(),
  resendEmailLink: jest.fn(),
  sharedReport: jest.fn(),
  trustCard: jest.fn(),
  checkTrustCard: jest.fn(),
  trustCardQrSrc: (slug: string) => `/api/v1/public/cards/${slug}/qr.png`,
  receipt: jest.fn(),
  publicOrder: jest.fn(),
  confirmOrder: jest.fn(),
  orderReceived: jest.fn(),
  orderNotReceived: jest.fn(),
  myOrderId: jest.fn(),
}));

const api = linkApi as unknown as Record<
  string,
  jest.Mock<(...args: unknown[]) => Promise<unknown>>
>;
const nav = router as unknown as Record<"push" | "replace" | "setParams", jest.Mock>;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode, signedIn: boolean) {
  const store = createAuthStore({ channel: false });
  if (signedIn) store.setSession({ accessToken: "t", user: { id: "u1" } as AuthUser });
  else store.markSignedOut({ broadcast: false });
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(
      ThemeProvider,
      null,
      createElement(
        I18nProvider,
        null,
        createElement(
          AuthContext.Provider,
          { value: store },
          createElement(ToastProvider, null, children),
        ),
      ),
    ),
  );
}

const apiError = (status: number, code: string, retry?: number) =>
  new ApiError({ status, code, message: code, retryAfterSeconds: retry ?? null });

const store = {
  platform: "instagram",
  handle: "chic.store.demo",
  url: "https://instagram.com/chic.store.demo",
};

const order = (o: Record<string, unknown> = {}) => ({
  reference: "TL-0042",
  store,
  items: [{ name: "Robe lin", size: "M", color: "Écru", qty: 1, unit_price: "89.000" }],
  total: "96.000",
  currency: "TND",
  payment_method: "cash_on_delivery",
  delivery_company: "ColisExpress",
  status: "pending_confirmation",
  buyer_confirmed: false,
  buyer_answer: null,
  delivered: false,
  rated: false,
  ...o,
});

beforeEach(() => {
  for (const fn of Object.values(api))
    if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
  nav.push.mockClear();
  nav.replace.mockClear();
  nav.setParams.mockClear();
  (logout as unknown as jest.Mock).mockClear();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
  api.myOrderId.mockResolvedValue(null);
});

describe("the order link", () => {
  it("shows the order, never the buyer, and sends a guest to the sign-in with the move", async () => {
    api.publicOrder.mockResolvedValue(order());
    await render(app(createElement(OrderLinkScreen, { token: "demo-tok" }), false));
    expect(await screen.findByText("Commande TL-0042")).toBeTruthy();
    expect(screen.getByText("Robe lin")).toBeTruthy();
    expect(screen.getByText("En attente de confirmation")).toBeTruthy();
    expect(screen.getByTestId("order-sign-in-note")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("order-move-confirm"));
    expect(nav.replace).toHaveBeenCalledWith("/sign-in?next=%2Fo%2Fdemo-tok%3Fdo%3Dconfirm");
    expect(api.confirmOrder).not.toHaveBeenCalled();
  });

  it("makes the move once on the way back from the sign-in and drops ?do=", async () => {
    mockParams.do = "confirm";
    api.publicOrder.mockResolvedValue(order());
    api.confirmOrder.mockResolvedValue(order({ status: "confirmed", buyer_confirmed: true }));
    api.myOrderId.mockResolvedValue("o1");
    await render(app(createElement(OrderLinkScreen, { token: "demo-tok" }), true));

    expect(await screen.findByTestId("order-done-confirm")).toBeTruthy();
    expect(api.confirmOrder).toHaveBeenCalledTimes(1);
    expect(api.confirmOrder).toHaveBeenCalledWith("demo-tok");
    expect(nav.setParams).toHaveBeenCalledWith({ do: undefined });
    expect(screen.getByText("Confirmée par vous")).toBeTruthy();

    await fireEvent.press(await screen.findByTestId("order-in-my-orders"));
    expect(nav.push).toHaveBeenCalledWith("/orders/o1");
  });

  it("words not_the_buyer and switches the account back to this link", async () => {
    api.publicOrder.mockResolvedValue(order());
    api.confirmOrder.mockRejectedValue(apiError(403, "not_the_buyer"));
    await render(app(createElement(OrderLinkScreen, { token: "demo-tok" }), true));

    await fireEvent.press(await screen.findByTestId("order-move-confirm"));
    expect(await screen.findByTestId("order-error-not_the_buyer")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("order-switch"));
    await waitFor(() => expect(logout).toHaveBeenCalled());
    expect(nav.replace).toHaveBeenCalledWith("/sign-in?next=%2Fo%2Fdemo-tok");
  });

  it("opens the claim started from the order after 'pas reçue'", async () => {
    api.publicOrder.mockResolvedValue(order({ status: "shipped", buyer_confirmed: true }));
    api.orderNotReceived.mockResolvedValue({
      order: order({ status: "shipped", buyer_confirmed: true, buyer_answer: "not_received" }),
      claim_draft: { order_id: "o9" },
    });
    await render(app(createElement(OrderLinkScreen, { token: "demo-tok" }), true));

    // the first move sits in the footer, the other one in the block
    expect(await screen.findByTestId("order-move-received")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("order-move-not_received"));
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith("/disputes/new?order=o9&about=store"),
    );
    expect(screen.getByText("Vous avez dit ne pas l'avoir reçue")).toBeTruthy();
  });

  it("offers the review on the order's screen after 'reçue', or says it is rated", async () => {
    api.publicOrder.mockResolvedValue(
      order({ status: "delivered", buyer_confirmed: true, buyer_answer: "received" }),
    );
    api.myOrderId.mockResolvedValue("o7");
    await render(app(createElement(OrderLinkScreen, { token: "demo-tok" }), true));
    await screen.findByTestId("order-in-my-orders");
    await fireEvent.press(screen.getByTestId("order-review"));
    expect(nav.push).toHaveBeenCalledWith("/orders/o7");
  });

  it("says when the store already got a review for this order", async () => {
    api.publicOrder.mockResolvedValue(
      order({ status: "delivered", buyer_confirmed: true, buyer_answer: "received", rated: true }),
    );
    await render(app(createElement(OrderLinkScreen, { token: "demo-tok" }), true));
    expect(await screen.findByTestId("order-rated")).toBeTruthy();
    expect(screen.queryByTestId("order-review")).toBeNull();
  });

  it("says a dead link no longer works and leads a signed-in buyer to Mes commandes", async () => {
    api.publicOrder.mockRejectedValue(apiError(404, "not_found"));
    await render(app(createElement(OrderLinkScreen, { token: "gone" }), true));
    expect(await screen.findByTestId("link-gone")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("order-to-orders"));
    expect(nav.push).toHaveBeenCalledWith("/orders");
  });
});

const card = {
  store,
  badge: "verified",
  verification_kind: "social",
  verified_since: "2026-03-02T10:00:00Z",
  verified_until: null,
  business_phone: "+216 20 123 456",
  other_stores: [],
  name_changes: 0,
  claims_by_buyers: {
    tier: "single_report",
    reviewed_total: 1,
    under_review: 1,
    under_final_review: 0,
  },
  photos: { photos_indexed: 12, also_on_other_stores: 0, originals_registered: 4 },
  commerce: {
    orders_delivered_confirmed: 30,
    distinct_buyers: 25,
    ratings: { count: 2, average: 4.5 },
  },
  recent_ratings: [
    {
      id: "r1",
      month: "2026-09",
      proof_type: "order",
      stars: 5,
      comment: "Conforme",
      comment_hidden: false,
      store_reply: null,
      store_reply_hidden: false,
    },
  ],
  views: 8,
  generated_at: "2026-10-16T09:30:00Z",
  url: "http://127.0.0.1:3000/c/chic",
  story_url: "/api/v1/public/cards/chic/story.png",
  post_url: "/api/v1/public/cards/chic/post.png",
};

describe("the trust card", () => {
  it("shows the facts (a tier, never a score) and checks a number in the body only", async () => {
    api.trustCard.mockResolvedValue(card);
    api.checkTrustCard
      .mockResolvedValueOnce({ match: true })
      .mockResolvedValueOnce({ match: false });
    await render(app(createElement(TrustCardScreen, { slug: "chic" }), false));

    expect(await screen.findByTestId("card-sheet")).toBeTruthy();
    // the title and the store's head
    expect(screen.getAllByText("@chic.store.demo")).toHaveLength(2);
    expect(screen.getByText("Vérifiée")).toBeTruthy();
    expect(screen.getByText("Un signalement examiné par un modérateur.")).toBeTruthy();
    expect(screen.getByTestId("card-phone")).toBeTruthy();
    expect(screen.queryByText(/certifi/i)).toBeNull();

    await fireEvent.changeText(screen.getByTestId("card-check-input"), "+216 20 123 456");
    await fireEvent.press(screen.getByTestId("card-check-go"));
    expect(await screen.findByTestId("card-check-match")).toBeTruthy();
    expect(api.checkTrustCard).toHaveBeenCalledWith("chic", "+216 20 123 456");

    await fireEvent.changeText(screen.getByTestId("card-check-input"), "instagram.com/other");
    await fireEvent.press(screen.getByTestId("card-check-go"));
    expect(await screen.findByTestId("card-check-noMatch")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("card-full-report"));
    expect(nav.push).toHaveBeenCalledWith(
      `/check?q=${encodeURIComponent("https://instagram.com/chic.store.demo")}`,
    );
  });

  it("says a value too short is unreadable without asking the API", async () => {
    api.trustCard.mockResolvedValue(card);
    await render(app(createElement(TrustCardScreen, { slug: "chic" }), false));
    await fireEvent.changeText(await screen.findByTestId("card-check-input"), "ab");
    await fireEvent.press(screen.getByTestId("card-check-go"));
    expect(await screen.findByTestId("card-check-unreadable")).toBeTruthy();
    expect(api.checkTrustCard).not.toHaveBeenCalled();
  });

  it("says the card is no longer active (on open, or when the check finds it gone)", async () => {
    api.trustCard.mockResolvedValue(card);
    api.checkTrustCard.mockRejectedValue(apiError(404, "not_found"));
    await render(app(createElement(TrustCardScreen, { slug: "chic" }), false));
    await fireEvent.changeText(await screen.findByTestId("card-check-input"), "+21620123456");
    await fireEvent.press(screen.getByTestId("card-check-go"));
    expect(await screen.findByTestId("link-gone")).toBeTruthy();
    // the title and the notice both say it
    expect(screen.getAllByText("Cette carte n'est plus active")).toHaveLength(2);
    expect(screen.queryByTestId("card-check")).toBeNull();
  });
});

describe("the receipt", () => {
  it("shows a real receipt and its store, never the buyer", async () => {
    api.receipt.mockResolvedValue({
      valid: true,
      receipt_number: "R-2026-77",
      store: { platform: "trustlinktn", handle: "atelier", url: "http://x/stores/atelier" },
      issued_at: "2026-10-01T10:00:00Z",
      total: "120.000",
      items: 2,
      order_status: "delivered",
    });
    await render(app(createElement(ReceiptScreen, { number: "R-2026-77" }), false));
    expect(await screen.findByText("Reçu n° R-2026-77")).toBeTruthy();
    expect(screen.getByText("2 articles")).toBeTruthy();
    expect(screen.getByText("Livrée")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("receipt-store"));
    expect(nav.push).toHaveBeenCalledWith("/stores/atelier");
  });

  it("says no receipt has this number", async () => {
    api.receipt.mockResolvedValue({ valid: false, receipt_number: "R-0" });
    await render(app(createElement(ReceiptScreen, { number: "R-0" }), false));
    expect(await screen.findByTestId("receipt-invalid")).toBeTruthy();
    expect(screen.getByText("Numéro lu : R-0")).toBeTruthy();
  });
});

describe("the shared report", () => {
  it("shows the tier, the four counts and opens the full report", async () => {
    api.sharedReport.mockResolvedValue({
      store: {
        profile_id: null,
        name: "chic",
        url: store.url,
        platform: "instagram",
        handle: "chic.store.demo",
        verified: true,
        verification_kind: "native",
      },
      tier: "no_reports",
      counts: { public_disputes: 3, resolved: 2, unanswered: 1, confirmed_orders: 40 },
      as_of: "2026-10-16T09:00:00Z",
    });
    await render(app(createElement(SharedReportScreen, { code: "abc" }), false));
    expect(await screen.findByText("Vérifiée sur TrustLinkTN")).toBeTruthy();
    expect(screen.getByText("40")).toBeTruthy();
    expect(screen.getByText("Aucun signalement examiné pour l'instant.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("shared-full"));
    expect(nav.push).toHaveBeenCalledWith(`/check?q=${encodeURIComponent(store.url)}`);
  });

  it("says how long to wait on a rate limit, then reads again", async () => {
    api.sharedReport.mockRejectedValueOnce(apiError(429, "rate_limited", 120));
    await render(app(createElement(SharedReportScreen, { code: "abc" }), false));
    expect(
      await screen.findByText("Trop d'ouvertures depuis votre connexion. Réessayez dans 2 min."),
    ).toBeTruthy();
    api.sharedReport.mockRejectedValueOnce(apiError(404, "not_found"));
    await fireEvent.press(screen.getByTestId("link-retry"));
    expect(await screen.findByTestId("link-gone")).toBeTruthy();
  });
});

describe("the e-mail link", () => {
  it("posts the token once and leads to Mise en route when it verified the store", async () => {
    api.verifyEmailLink.mockResolvedValue({ verified: true, native_store_verified: true });
    await render(app(createElement(VerifyEmailScreen, { token: "tok-1" }), false));
    expect(await screen.findByTestId("email-store-verified")).toBeTruthy();
    expect(screen.getByText("Adresse e-mail confirmée")).toBeTruthy();
    expect(api.verifyEmailLink).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId("email-to-setup"));
    expect(nav.replace).toHaveBeenCalledWith("/sign-in?next=%2Fsetup");
  });

  it("offers a new link to a signed-in reader of a dead link", async () => {
    api.verifyEmailLink.mockRejectedValue(apiError(400, "email_token_invalid"));
    api.resendEmailLink.mockResolvedValue(undefined);
    await render(app(createElement(VerifyEmailScreen, { token: "old" }), true));
    expect(await screen.findByText("Ce lien ne marche plus")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("email-resend"));
    expect(await screen.findByTestId("email-sent")).toBeTruthy();
  });

  it("sends a guest with an incomplete link to the sign-in that comes back here", async () => {
    await render(app(createElement(VerifyEmailScreen, { token: null }), false));
    expect(screen.getByText("Ce lien est incomplet")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("email-sign-in"));
    expect(nav.replace).toHaveBeenCalledWith("/sign-in?next=%2Fverify-email");
    expect(api.verifyEmailLink).not.toHaveBeenCalled();
  });
});
