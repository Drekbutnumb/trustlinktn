/**
 * The thread inside an order on the phone (the website's OrderTalk): the newest messages with the
 * order's steps, the pay-first warning under a store's message for the buyer, the message box,
 * "Ouvrir dans Messages", the thread read again every 15 s while the screen is in front, and the
 * line for an order-book buyer without an account (no box).
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { AppState } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { OrderTalk } from "../components/OrderTalk";
import * as ordersApi from "../orders/api";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
    useLocalSearchParams: () => ({}),
    // the screen is in front: the effect runs as on mount
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) => (key === "tl_locale" ? "fr" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("../orders/api", () => ({ orderThread: jest.fn() }));

const thread = ordersApi.orderThread as unknown as jest.Mock<
  (...args: unknown[]) => Promise<unknown>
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

const ITEMS = [
  {
    type: "event",
    status: "confirmed",
    status_name: { fr: "Confirmée" },
    at: "2026-10-15T18:49:00Z",
  },
  {
    type: "message",
    id: "m1",
    side: "store",
    mine: false,
    body: "Payez une avance par D17 svp",
    photo: null,
    at: "2026-10-15T19:01:00Z",
    masked: false,
    pay_first: true,
    seen: true,
    removed: false,
  },
];
const CONV = { id: "conv-1", closed: false, can_write: true, closes_at: null };

beforeEach(() => {
  thread.mockReset();
  (router.push as jest.Mock).mockReset();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("the order's thread", () => {
  it("shows the messages and steps, warns the buyer under a pay-first message, opens Messages", async () => {
    thread.mockResolvedValue({ id: "conv-1", conversation: CONV, items: ITEMS });
    await render(
      wrap(
        createElement(OrderTalk, {
          orderId: "o1",
          them: "Chic Store",
          store: false,
          hasMessages: true,
          canTalk: true,
        }),
      ),
    );
    expect(await screen.findByTestId("order-thread")).toBeTruthy();
    expect(screen.getAllByTestId("order-message")).toHaveLength(1);
    expect(screen.getByText(/Confirmée/)).toBeTruthy();
    expect(screen.getByTestId("pay-first-warning")).toBeTruthy();
    expect(screen.getByTestId("order-composer")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("order-open-messages"));
    expect(router.push).toHaveBeenCalledWith("/messages?c=conv-1");
  });

  it("never warns the store about its own words", async () => {
    thread.mockResolvedValue({
      id: "conv-1",
      conversation: CONV,
      items: [{ ...ITEMS[1], mine: true }],
    });
    await render(
      wrap(
        createElement(OrderTalk, {
          orderId: "o1",
          them: "@amira",
          store: true,
          hasMessages: true,
          canTalk: true,
        }),
      ),
    );
    expect(await screen.findByTestId("order-thread")).toBeTruthy();
    expect(screen.queryByTestId("pay-first-warning")).toBeNull();
  });

  it("reads the thread again every 15 s, by the conversation's id", async () => {
    jest.useFakeTimers();
    // the app in front (the jest preset mocks AppState)
    Object.defineProperty(AppState, "currentState", { value: "active", configurable: true });
    thread.mockResolvedValue({ id: "conv-1", conversation: CONV, items: ITEMS });
    await render(
      wrap(
        createElement(OrderTalk, {
          orderId: "o1",
          them: "Chic Store",
          store: false,
          hasMessages: true,
          canTalk: true,
        }),
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(thread).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(thread).toHaveBeenCalledTimes(2);
    expect(thread).toHaveBeenLastCalledWith("o1", undefined, "conv-1");
  });

  it("opens no conversation before the first message, and has none for a buyer without an account", async () => {
    await render(
      wrap(
        createElement(OrderTalk, {
          orderId: "o1",
          them: "",
          store: true,
          hasMessages: false,
          canTalk: false,
        }),
      ),
    );
    // the website's own words (never a missing key on screen)
    expect(screen.getByTestId("order-no-conversation")).toBeTruthy();
    expect(
      screen.getByText(
        "Cet acheteur n'a pas de compte sur TrustLinkTN : pas de conversation possible.",
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("order-composer")).toBeNull();
    expect(screen.queryByTestId("order-open-messages")).toBeNull();
    expect(thread).not.toHaveBeenCalled();
  });

  it("shows the box at once when the order has no message yet", async () => {
    await render(
      wrap(
        createElement(OrderTalk, {
          orderId: "o1",
          them: "Chic Store",
          store: false,
          hasMessages: false,
          canTalk: true,
        }),
      ),
    );
    expect(screen.getByTestId("order-composer")).toBeTruthy();
    expect(
      screen.getByPlaceholderText("Un message à la boutique, sur cette commande."),
    ).toBeTruthy();
    expect(thread).not.toHaveBeenCalled();
  });
});
