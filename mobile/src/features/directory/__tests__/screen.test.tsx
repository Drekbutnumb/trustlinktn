/**
 * The directory on the phone (the website's DirectoryScreen): both kinds of store side by side
 * with their tags, a card opens the store's page (its own `page_slug`, else the one asked for,
 * else its report), "Voir plus" for the next page, the neutral orders and the filters in the
 * route, the empty state.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { createAuthStore } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { DirectoryScreen } from "../components/DirectoryScreen";
import * as directoryApi from "../web/api";
import { forgetStorePages } from "../web/hooks";

let mockRouteParams: Record<string, string> = {};

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockRouteParams,
}));

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  getItem: (key: string) => (key === "tl_locale" ? "fr" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    useReference: () => ({
      data: {
        platforms: [
          { code: "instagram", name: "Instagram" },
          { code: "facebook", name: "Facebook" },
        ],
        names: {},
      },
      error: null,
      loading: false,
      reload: () => undefined,
    }),
  };
});

jest.mock("../web/api", () => ({
  listDirectory: jest.fn(),
  listCommunities: jest.fn(() => Promise.resolve([])),
  storePageOf: jest.fn(),
}));

const api = directoryApi as unknown as Record<
  "listDirectory" | "listCommunities" | "storePageOf",
  jest.Mock<(...args: unknown[]) => Promise<unknown>>
>;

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

function card(id: string, extra: Record<string, unknown> = {}) {
  return {
    profile_id: id,
    platform: "instagram",
    handle: `${id}.demo`,
    url: `https://www.instagram.com/${id}.demo/`,
    display_name: `@${id}.demo`,
    verified: true,
    verification_kind: "social",
    verified_since: "2026-06-01T00:00:00Z",
    followers: 5,
    posts: 2,
    communities: [],
    trust_card_url: null,
    page_slug: null,
    page_name: null,
    facts: {
      claims_tier: "no_reports",
      claims_under_review: 0,
      claims_reviewed: 0,
      orders_delivered_confirmed: 3,
      ratings: { count: 0, average: null },
    },
    viewer: { is_owner: false, following: false },
    ...extra,
  };
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  forgetStorePages();
  mockRouteParams = {};
  api.listCommunities.mockResolvedValue([]);
  api.storePageOf.mockResolvedValue(null);
});

describe("the directory", () => {
  it("shows both kinds side by side, each with its own tag, and opens a store's page", async () => {
    api.listDirectory.mockResolvedValue({
      items: [
        card("chic", { page_slug: "chic-store", page_name: "Chic Store" }),
        card("safa", {
          platform: "trustlinktn",
          verification_kind: null,
          page_slug: "safa-creations",
          page_name: "Safa Créations",
        }),
      ],
      next_cursor: null,
    });
    await render(app(createElement(DirectoryScreen)));
    await flush();

    expect(screen.getByText("Chic Store")).toBeTruthy();
    expect(screen.getByText("Safa Créations")).toBeTruthy();
    // a store born here never gets the plain tag
    // one card and the explanation under the list each: born here, and by its page elsewhere
    expect(screen.getAllByText("Vérifiée sur TrustLinkTN", { exact: true })).toHaveLength(2);
    expect(screen.getAllByText("Vérifiée", { exact: true })).toHaveLength(2);
    const tags = screen.getAllByTestId("directory-tag");
    expect(tags).toHaveLength(2 + 2); // two cards, then the two tags explained under the list
    // a card that carries its page is never looked up
    expect(api.storePageOf).not.toHaveBeenCalled();
    expect(screen.getByText("C'est toute la liste.")).toBeTruthy();

    await fireEvent.press(screen.getAllByTestId("directory-store")[0]!);
    expect(router.push).toHaveBeenCalledWith("/stores/chic-store");
  });

  it("asks for the page of an older card, and opens the report of a store without one", async () => {
    api.listDirectory.mockResolvedValue({ items: [card("chic")], next_cursor: null });
    api.storePageOf.mockResolvedValue(null);
    await render(app(createElement(DirectoryScreen)));
    await flush();
    await flush();
    expect(api.storePageOf).toHaveBeenCalledWith("chic");
    expect(screen.getByText("Voir son rapport dans Vérifier")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("directory-store"));
    expect(router.push).toHaveBeenCalledWith(
      `/check?q=${encodeURIComponent("https://www.instagram.com/chic.demo/")}`,
    );
  });

  it("loads the next page with 'Voir plus'", async () => {
    api.listDirectory
      .mockResolvedValueOnce({ items: [card("a", { page_slug: "a" })], next_cursor: "c1" })
      .mockResolvedValueOnce({
        items: [card("a", { page_slug: "a" }), card("b", { page_slug: "b" })],
        next_cursor: null,
      });
    await render(app(createElement(DirectoryScreen)));
    await flush();
    expect(screen.getAllByTestId("directory-store")).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("directory-more"));
    await flush();
    expect(api.listDirectory).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: "name" }),
      "c1",
      20,
    );
    // the same store is never shown twice
    expect(screen.getAllByTestId("directory-store")).toHaveLength(2);
    expect(screen.queryByTestId("directory-more")).toBeNull();
  });

  it("keeps the filters in the route: the neutral orders, and the filters read back", async () => {
    mockRouteParams = { platform: "trustlinktn", sort: "followers" };
    api.listDirectory.mockResolvedValue({ items: [], next_cursor: null });
    await render(app(createElement(DirectoryScreen)));
    await flush();
    expect(api.listDirectory).toHaveBeenCalledWith(
      { q: "", platform: "trustlinktn", community: null, sort: "followers" },
      null,
      20,
      expect.anything(),
    );
    // filtered and empty: says so, and offers to clear
    expect(
      screen.getByText("Aucune boutique de l'annuaire ne correspond à ces filtres."),
    ).toBeTruthy();
    expect(screen.getByText("Filtres · 1")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("directory-sort-active"));
    expect(router.setParams).toHaveBeenCalledWith({
      q: undefined,
      platform: "trustlinktn",
      community: undefined,
      sort: "active",
    });
    await fireEvent.press(screen.getByTestId("directory-clear-all"));
    expect(router.setParams).toHaveBeenLastCalledWith({
      q: undefined,
      platform: undefined,
      community: undefined,
      sort: "followers",
    });
  });

  it("says when the directory does not answer, and tries again", async () => {
    api.listDirectory.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({
      items: [card("chic", { page_slug: "chic-store", page_name: "Chic Store" })],
      next_cursor: null,
    });
    await render(app(createElement(DirectoryScreen)));
    await flush();
    expect(screen.getByText("L'annuaire ne répond pas pour l'instant.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("directory-retry"));
    await flush();
    expect(screen.getByText("Chic Store")).toBeTruthy();
  });
});
