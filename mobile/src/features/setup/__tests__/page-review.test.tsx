import { describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { StatusScreen } from "../components/window/screens";
import { HOW, isPageReview } from "../web/data";
import type { StoreVerification } from "../web/api";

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
  return createElement(
    SafeAreaProvider,
    { initialMetrics: metrics },
    createElement(ThemeProvider, null, createElement(I18nProvider, null, children)),
  );
}

function verification(over: Partial<StoreVerification> = {}): StoreVerification {
  return {
    state: "review",
    kind: "social",
    method: "bio_code",
    challenge_id: "c1",
    code: "TL-7F3K9M",
    expires_at: null,
    attempts: 1,
    last_check_result: "code_in_page_body",
    email_hint: null,
    verified_at: null,
    valid_until: null,
    refused_reason: null,
    ...over,
  };
}

describe("a code read outside the bio, with a moderator", () => {
  it("tells it from a screenshot sent to a moderator", () => {
    expect(isPageReview(verification())).toBe(true);
    expect(isPageReview(verification({ method: "screenshot" }))).toBe(false);
    expect(isPageReview(verification({ state: "pending" }))).toBe(false);
    expect(HOW.reviewPage.map((s) => s.key)).toEqual(["found", "looks", "answer"]);
  });

  it("says a moderator checks who posted the code, never a screenshot", async () => {
    await render(app(createElement(StatusScreen, { view: "review", onPage: true })));
    expect(
      screen.getByText(/pas dans la bio ni la description, où vous seul écrivez/),
    ).toBeTruthy();
    expect(screen.getByText("Code lu sur la page")).toBeTruthy();
    expect(screen.queryByText("Capture importée")).toBeNull();
  });

  it("keeps the screenshot's words for a screenshot", async () => {
    await render(app(createElement(StatusScreen, { view: "review" })));
    expect(screen.getByText("Capture importée")).toBeTruthy();
    expect(screen.queryByText("Code lu sur la page")).toBeNull();
  });
});
