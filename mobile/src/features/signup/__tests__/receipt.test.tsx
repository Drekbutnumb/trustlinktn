import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { createAuthStore } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { StoreReceipt } from "../components/StoreReceipt";

const mockReceipt = jest.fn<() => Promise<unknown>>();

jest.mock("../web/api", () => ({
  getStoreReceipt: () => mockReceipt(),
}));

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

function app(children: ReactNode) {
  const store = createAuthStore({ channel: false });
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

const RECEIPT = {
  challenge_id: "c1",
  status: "verified",
  store: { platform: "tiktok", handle: "chic.store.demo" },
  taken_at: "2026-11-16T10:00:00Z",
  title: "Chic Store",
  description: "Bio TL-7F3K9M livraison",
  screenshot_url: "http://127.0.0.1:8333/shot.png",
  bio_url: "http://127.0.0.1:8333/shot-bio.png",
  expires_in: 600,
};

describe("the store receipt", () => {
  it("shows what the check read and undoes it only after the confirmation", async () => {
    mockReceipt.mockResolvedValue(RECEIPT);
    const onWithdraw = jest.fn(async () => {});
    await render(app(createElement(StoreReceipt, { challengeId: "c1", onWithdraw })));
    expect(await screen.findByTestId("store-receipt-picture")).toBeTruthy();
    expect(screen.queryByText("Chic Store")).toBeNull();

    await fireEvent.press(screen.getByTestId("store-not-mine"));
    await fireEvent.press(screen.getByTestId("store-withdraw-no"));
    expect(onWithdraw).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("store-not-mine"));
    await fireEvent.press(screen.getByTestId("store-withdraw-yes"));
    await waitFor(() => expect(onWithdraw).toHaveBeenCalledTimes(1));
  });

  it("says so when the undo fails, and still offers the not-mine link without a reading", async () => {
    mockReceipt.mockRejectedValue(new Error("none"));
    const onWithdraw = jest.fn(async () => {
      throw new Error("down");
    });
    await render(app(createElement(StoreReceipt, { challengeId: "c1", onWithdraw })));
    await fireEvent.press(screen.getByTestId("store-not-mine"));
    await fireEvent.press(screen.getByTestId("store-withdraw-yes"));
    expect(await screen.findByText("Impossible d'annuler pour le moment. Réessayez.")).toBeTruthy();
    expect(screen.queryByTestId("store-receipt")).toBeNull();
  });
});
