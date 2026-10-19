import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen, waitFor } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/errors";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import {
  memoryBackend,
  OFFLINE_KEYS,
  readOffline,
  saveOffline,
  setOfflineBackend,
  setOfflineOwner,
} from "@/lib/offline";
import { ThemeProvider } from "@/theme";

import { OrderScreen } from "../components/OrderScreen";
import * as ordersApi from "../orders/api";

const mockValues = new Map<string, string>([["tl_locale", "fr"]]);

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock("@/lib/storage", () => ({
  KEYS: {
    locale: "tl_locale",
    theme: "tl_theme",
    reducedMotion: "tl_reduced_motion",
    offlineOff: "tl_offline_off",
    offlineOwner: "tl_offline_owner",
  },
  getItem: (key: string) => mockValues.get(key) ?? null,
  setItem: (key: string, value: string) => void mockValues.set(key, value),
  removeItem: (key: string) => void mockValues.delete(key),
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    useCounters: () => ({ reload: () => Promise.resolve() }),
  };
});

jest.mock("@/lib/no-capture", () => ({ useNoScreenCapture: () => undefined }));
jest.mock("@/features/proofs", () => ({ OrderProofs: () => null }));
jest.mock("../components/OrderTalk", () => ({ OrderTalk: () => null }));
jest.mock("../orders/api", () => ({
  getMine: jest.fn(),
  getStore: jest.fn(),
  getStoreFacts: jest.fn(),
  openOrderConversation: jest.fn(),
}));

const getMine = ordersApi.getMine as unknown as jest.Mock<(...a: unknown[]) => Promise<unknown>>;
const getFacts = ordersApi.getStoreFacts as unknown as jest.Mock<
  (...a: unknown[]) => Promise<unknown>
>;

const ORDER = {
  id: "o-1",
  reference: "ORD-7Q2K",
  source: "market",
  status: "shipped",
  status_name: { fr: "Expédiée" },
  buyer_answer: null,
  next_action: null,
  can_cancel: false,
  expected_on: "2026-10-21",
  steps: [{ status: "pending_confirmation", at: "2026-10-18T10:00:00Z" }],
  lines: [{ id: "l1", product_id: "p1", name: "Robe lin", quantity: 1, photo: null }],
  total: "57",
  subtotal: "50",
  fee: "7",
  store: { name: "Chic Store", slug: "chic-store" },
  delivery: { city: "Sfax", mode: "carrier" },
  contact_views: [],
  last_message: null,
  how_it_went: null,
  tracking_number: null,
  receipt_number: null,
  another_day: null,
  last_event: null,
};

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function wrap(children: ReactNode) {
  const store = createAuthStore({ channel: false });
  store.setSession({ accessToken: "t", user: { id: "u1", nickname: "amira" } as AuthUser });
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

const offline = () =>
  new ApiError({ status: 0, code: "network_error", message: "Network request failed" });

beforeEach(() => {
  getMine.mockReset();
  getFacts.mockReset();
  getFacts.mockRejectedValue(offline());
  setOfflineBackend(memoryBackend());
  setOfflineOwner("u1");
});

describe("one order without a network", () => {
  it("keeps a copy of a fresh order and shows no band", async () => {
    getMine.mockResolvedValue(ORDER);
    await render(wrap(createElement(OrderScreen, { id: "o-1" })));
    expect(await screen.findByText("ORD-7Q2K")).toBeTruthy();
    expect(screen.queryByTestId("offline-band")).toBeNull();
    await waitFor(() => expect(readOffline(OFFLINE_KEYS.order("o-1"))?.value).toEqual(ORDER));
  });

  it("shows the saved copy with its date and turns the actions off", async () => {
    saveOffline(OFFLINE_KEYS.order("o-1"), ORDER, Date.UTC(2026, 9, 19, 13, 2));
    getMine.mockRejectedValue(offline());
    await render(wrap(createElement(OrderScreen, { id: "o-1" })));
    expect(await screen.findByTestId("offline-band")).toBeTruthy();
    expect(screen.getByText(/Hors ligne · données du 19\/10 à 14:02/)).toBeTruthy();
    expect(screen.getByText("ORD-7Q2K")).toBeTruthy();
    expect(screen.getByTestId("order-open-dispute").props.accessibilityState?.disabled).toBe(true);
  });

  it("says the order is missing when nothing was saved", async () => {
    getMine.mockRejectedValue(offline());
    await render(wrap(createElement(OrderScreen, { id: "o-1" })));
    expect(await screen.findByTestId("order-missing")).toBeTruthy();
  });
});
