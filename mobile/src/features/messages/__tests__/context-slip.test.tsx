/**
 * The order slip of a store's conversation on the phone (the website's context-slip tests): the
 * buyer's phone, once shown, is grouped like the order page's ("+216 23 510 102", isolated left to
 * right in Arabic too), never the raw E.164; "Voir la commande" opens the store's side of the order
 * through the one route helper.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "@/lib/i18n";
import { storeOrderHref } from "@/lib/routes";
import { ThemeProvider } from "@/theme";

import * as webApi from "../web/api";
import { ContextSheet } from "../components/ContextSheet";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) => (key === "tl_locale" ? "fr" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("../web/api", () => ({
  ...jest.requireActual<typeof import("../web/api")>("../web/api"),
  showContact: jest.fn(),
}));

const showContact = webApi.showContact as unknown as jest.Mock<
  (orderId: string, field: string) => Promise<unknown>
>;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function wrap(children: ReactNode) {
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(ThemeProvider, null, createElement(I18nProvider, null, children)),
  );
}

/** A store's side of an order conversation, as `GET /me/conversations/{id}` gives it. */
const CONVERSATION = {
  id: "conv-1",
  side: "store",
  closed: false,
  kind: "order",
  other: { kind: "buyer", name: "amira", slug: null, verification_kind: null },
  order: {
    id: "order-1",
    reference: "ORD-ABC123",
    status: "confirmed",
    lines: [{ name: "Sac cuir camel", options: { colour: "camel" } }],
    subtotal: "120.000",
    fee: "7.000",
    total: "127.000",
    delivery: { city: "Sfax", governorate: "sfax" },
    steps: [],
  },
  product: null,
  store_facts: null,
  buyer_record: null,
};

async function slip() {
  await render(
    wrap(
      createElement(ContextSheet, {
        conv: CONVERSATION as never,
        open: true,
        onClose: () => undefined,
      }),
    ),
  );
}

beforeEach(() => {
  (router.push as jest.Mock).mockReset();
  showContact
    .mockReset()
    .mockImplementation(async (_id, field) =>
      field === "phone" ? { value: "+21623510102" } : { value: "Route de Tunis km 4, Sfax" },
    );
});

describe("the order slip of a store's conversation", () => {
  it("shows the buyer's phone like the order page: grouped, isolated left to right", async () => {
    await slip();
    // masked until "Afficher"
    expect(screen.getByTestId("conversation-phone").props.children).toBe(
      "⁦+216 •• ••• •••⁩",
    );
    await fireEvent.press(screen.getByTestId("conversation-contact"));
    expect(await screen.findByText("⁦+216 23 510 102⁩")).toBeTruthy();
    expect(screen.queryByText(/\+21623510102/)).toBeNull(); // never the raw E.164
    expect(showContact).toHaveBeenCalledWith("order-1", "phone");
    expect(screen.getByText("Route de Tunis km 4, Sfax")).toBeTruthy();
  });

  it("opens the order on the store's side through the one route helper", async () => {
    await slip();
    await fireEvent.press(screen.getByText("Voir la commande"));
    expect(router.push).toHaveBeenCalledWith(storeOrderHref("order-1"));
  });
});
