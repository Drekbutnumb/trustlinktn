/**
 * The frame's screens with the app's words: a screen that throws shows the website's error screen
 * (errors.generic, "Réessayer", "Retour à l'accueil") in its place, and "Réessayer" draws it again;
 * an unknown path shows "Page introuvable" with its way home.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { NotFoundScreen } from "../components/NotFoundScreen";
import { ScreenBoundary } from "../components/ScreenBoundary";

jest.mock("expo-router", () => ({
  router: { canDismiss: jest.fn(() => false), dismissAll: jest.fn(), replace: jest.fn() },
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

function app(children: ReactNode) {
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(ThemeProvider, null, createElement(I18nProvider, null, children)),
  );
}

let broken = true;
let quiet: { mockRestore(): void } | null = null;
function Fragile() {
  if (broken) throw new Error("boom");
  return createElement(Text, null, "drawn again");
}

beforeEach(() => {
  broken = true;
  (router.replace as jest.Mock).mockClear();
  // React reports the caught error on the console: expected here
  quiet = jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  quiet?.mockRestore();
});

describe("ScreenBoundary", () => {
  it("shows the error screen in place of a screen that throws, and draws it again on retry", async () => {
    await render(app(createElement(ScreenBoundary, null, createElement(Fragile))));
    expect(screen.getByText("Une erreur est survenue")).toBeTruthy();
    expect(screen.getByText("Réessayez dans un instant.")).toBeTruthy();
    expect(screen.getByText("Retour à l'accueil")).toBeTruthy();

    broken = false;
    await fireEvent.press(screen.getByTestId("error-retry"));
    expect(screen.getByText("drawn again")).toBeTruthy();
  });

  it("goes back to Accueil", async () => {
    await render(app(createElement(ScreenBoundary, null, createElement(Fragile))));
    broken = false;
    await fireEvent.press(screen.getByTestId("error-home"));
    expect(router.replace).toHaveBeenCalledWith("/(tabs)/home");
  });
});

describe("NotFoundScreen", () => {
  it("says the page is not there and goes back to Accueil", async () => {
    await render(app(createElement(NotFoundScreen)));
    expect(screen.getByText("404")).toBeTruthy();
    expect(screen.getByText("Page introuvable")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("not-found-home"));
    expect(router.replace).toHaveBeenCalledWith("/(tabs)/home");
  });
});
