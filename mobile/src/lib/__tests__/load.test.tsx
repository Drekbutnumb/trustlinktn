import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";

import { ApiError } from "@/lib/api/errors";
import { I18nProvider } from "@/lib/i18n";
import { isTransient, LoadFailure } from "@/lib/load";
import fr from "@/shared/messages/fr.json";
import { ThemeProvider } from "@/theme";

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

function wrap(children: ReactNode) {
  return createElement(ThemeProvider, null, createElement(I18nProvider, null, children));
}

const down = new ApiError({ status: 503, code: "service_unavailable", message: "down" });
const limited = new ApiError({ status: 429, code: "rate_limited", message: "slow" });

describe("isTransient", () => {
  it("is true for a dead, a refused or a rate-limited API, never for a missing page", () => {
    expect(isTransient(down)).toBe(true);
    expect(isTransient(limited)).toBe(true);
    expect(isTransient(new TypeError("Failed to fetch"))).toBe(true);
    expect(isTransient(new ApiError({ status: 404, code: "not_found", message: "" }))).toBe(false);
    expect(isTransient(new ApiError({ status: 403, code: "forbidden", message: "" }))).toBe(false);
  });
});

describe("LoadFailure", () => {
  it("names the failure in the website's words and retries", async () => {
    const onRetry = jest.fn();
    await render(wrap(createElement(LoadFailure, { error: limited, onRetry })));
    expect(screen.getByText(fr.errors.generic.title)).toBeTruthy();
    expect(screen.getByText(fr.errors.codes.rate_limited)).toBeTruthy();
    await fireEvent.press(screen.getByText(fr.common.actions.retry));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("says the connection failed when the network is down", async () => {
    await render(
      wrap(createElement(LoadFailure, { error: new TypeError("x"), onRetry: () => {} })),
    );
    expect(screen.getByText(fr.errors.network)).toBeTruthy();
  });
});
