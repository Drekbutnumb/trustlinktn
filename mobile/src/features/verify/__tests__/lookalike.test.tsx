import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement } from "react";
import { Linking } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { LookalikeBand } from "../components/LookalikeBand";
import { type Lookalike, lookalikesOf } from "../web/lookalike";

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

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const CHIC: Lookalike = {
  platform: "instagram",
  handle: "chic.store.demo",
  name: "Chic Store",
  verification_kind: "social",
  store_slug: "chic-store",
  url: "https://www.instagram.com/chic.store.demo/",
};

function band(items: Lookalike[]) {
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(
      ThemeProvider,
      null,
      createElement(I18nProvider, null, createElement(LookalikeBand, { items })),
    ),
  );
}

describe("the lookalike band", () => {
  it("names the verified store this page is not linked to, as a fact", async () => {
    await render(band([CHIC]));
    expect(
      screen.getByText("Cette page n'est pas reliée à @chic.store.demo (Vérifiée)."),
    ).toBeTruthy();
    expect(screen.getByText("Les noms se ressemblent.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("lookalike-see"));
    expect(router.push).toHaveBeenCalledWith("/stores/chic-store");
  });

  it("opens the page elsewhere when the store has no page here", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    await render(band([{ ...CHIC, store_slug: null }]));
    await fireEvent.press(screen.getByTestId("lookalike-see"));
    expect(open).toHaveBeenCalledWith(CHIC.url);
  });

  it("shows nothing without a close verified name", async () => {
    await render(band(lookalikesOf({})));
    expect(screen.queryByTestId("report-lookalike")).toBeNull();
  });
});
