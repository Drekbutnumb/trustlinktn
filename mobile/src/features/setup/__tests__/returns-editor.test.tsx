/**
 * "Retours et échanges" once the store is open (Ma boutique › Réglages): the rule picked at the
 * set-up shows as picked (the rehearsal found an empty box while the store page showed "Échange
 * sous 7 jours"), and the store's own words replace it, one or the other, saved like the set-up.
 */
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { StoreReturnsEditor } from "../index";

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

const mockChangeDetails = jest.fn();
const mockRule = {
  code: "exchange_7",
  title: { fr: "Échange 7 jours", ar: "استبدال 7 أيام", en: "7-day exchange" },
  text: {
    fr: "Échange sous 7 jours, article non porté.",
    ar: "استبدال خلال 7 أيام.",
    en: "Exchange within 7 days.",
  },
};
let mockDetails = {
  tint: null,
  return_policy: "exchange_7" as string | null,
  return_policy_text: "",
};

jest.mock("../web/hooks/useStoreSetup", () => ({
  useStoreSetup: () => ({
    load: {
      status: "ready",
      store: { kind: "native", verification: { state: "verified" }, steps: [] },
      reference: { return_policies: [mockRule], limits: {} },
    },
    details: mockDetails,
    delivery: {},
    changeDetails: mockChangeDetails,
    changeDelivery: jest.fn(),
    importLogo: jest.fn(),
    skipProduct: jest.fn(),
    saving: "idle",
    errors: {},
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode) {
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(ThemeProvider, null, createElement(I18nProvider, null, children)),
  );
}

describe("the returns in Ma boutique › Réglages", () => {
  it("shows the rule the store picked, the words box empty", async () => {
    await render(app(createElement(StoreReturnsEditor)));
    expect(screen.getByTestId("returns-editor")).toBeTruthy();
    expect(screen.getByTestId("rule-exchange_7")).toBeChecked();
    expect(screen.getByTestId("returns-text").props.value).toBe("");
    expect(screen.getByText("Échange sous 7 jours, article non porté.")).toBeTruthy();
  });

  it("replaces the rule with the store's own words (never both)", async () => {
    await render(app(createElement(StoreReturnsEditor)));
    fireEvent.changeText(screen.getByTestId("returns-text"), "Échange sous 10 jours.");
    expect(mockChangeDetails).toHaveBeenLastCalledWith({
      return_policy_text: "Échange sous 10 jours.",
      return_policy: null,
    });
  });

  it("clears the rule on a second tap", async () => {
    mockDetails = { ...mockDetails, return_policy: "exchange_7" };
    await render(app(createElement(StoreReturnsEditor)));
    fireEvent.press(screen.getByTestId("rule-exchange_7"));
    expect(mockChangeDetails).toHaveBeenLastCalledWith({ return_policy: null });
  });
});
