/**
 * Vérifier and a pasted listing (the website's ListingLink): "Annonce de <seller>" over the seller's
 * report, the seller's own page as the link that is shared and gets a receipt, and the unresolved
 * panel worded by its reason (`short_link | not_allowed | not_read | seller_hidden | no_shop | gone`).
 */
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import type { StoreLookup } from "@/lib/api";
import { createAuthStore } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { LinkUnresolved, ListingFrom } from "../components/ListingLink";
import { reportLink, storeName, unresolvedWords, type UnresolvedWhy } from "../data";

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

const from = {
  platform: "tayara",
  listing_url: "https://www.tayara.tn/item/123/",
  seller_url: "https://www.tayara.tn/shop/meubles-demo/",
  seller_name: "Meubles Demo",
  found_at: "2026-10-14T09:00:00Z",
};

const lookup = (extra: Partial<StoreLookup> = {}) =>
  ({
    kind: "store",
    display: "tayara: https://www.tayara.tn/item/123/",
    store: null,
    resolved_from: null,
    ...extra,
  }) as unknown as StoreLookup;

describe("a listing resolved to its seller", () => {
  it("is about the seller's own page: its link, then its name", () => {
    const listing = "https://www.tayara.tn/item/123/";
    expect(reportLink(lookup({ resolved_from: from }), listing)).toBe(from.seller_url);
    expect(reportLink(lookup(), listing)).toBe(listing);
    expect(storeName(lookup({ resolved_from: from }))).toBe("Meubles Demo");
    // the store's own name first; a person's profile has no seller name (never kept)
    expect(
      storeName(
        lookup({
          resolved_from: from,
          store: { name: "Meubles Sfax" } as StoreLookup["store"],
        }),
      ),
    ).toBe("Meubles Sfax");
    expect(storeName(lookup({ resolved_from: { ...from, seller_name: null } }))).toBe(
      "tayara: https://www.tayara.tn/item/123/",
    );
  });

  it("says so above the report", async () => {
    await render(app(createElement(ListingFrom, { from, seller: "Meubles Demo" })));
    expect(screen.getByTestId("report-listing")).toBeTruthy();
    expect(screen.getByText("Annonce de Meubles Demo")).toBeTruthy();
    expect(
      screen.getByText(
        /vendeur nommé par la page publique de l'annonce sur Tayara, lue le 14 octobre/,
      ),
    ).toBeTruthy();
  });
});

describe("a link not matched to a store", () => {
  const why = (reason: UnresolvedWhy["reason"], listing = true, platform = "facebook") => ({
    reason,
    platform,
    listing,
  });

  it("is worded by its reason, the title by whether it was a listing", () => {
    expect(unresolvedWords(null)).toEqual({
      title: "unresolvedTitle",
      text: { key: "unresolved" },
      reason: "short_link",
    });
    expect(unresolvedWords(why("short_link", false))).toEqual({
      title: "unresolvedTitle",
      text: { key: "unresolved" },
      reason: "short_link",
    });
    for (const reason of ["not_allowed", "not_read", "seller_hidden", "no_shop", "gone"] as const) {
      expect(unresolvedWords(why(reason))).toEqual({
        title: "unresolvedListingTitle",
        text: { key: `unresolvedWhy.${reason}`, platform: "facebook" },
        reason,
      });
    }
  });

  it("says why, and offers the seller's page or a screenshot", async () => {
    const paste = jest.fn();
    const shot = jest.fn();
    await render(
      app(
        createElement(LinkUnresolved, {
          why: why("not_allowed"),
          onPastePage: paste,
          onSendShot: shot,
        }),
      ),
    );
    expect(screen.getByTestId("verify-unresolved-not_allowed")).toBeTruthy();
    expect(screen.getByText("Cette annonce n'a pas pu être reliée à une boutique.")).toBeTruthy();
    expect(screen.getByText(/^Facebook n'autorise pas la lecture automatique/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("verify-paste-page"));
    await fireEvent.press(screen.getByTestId("verify-send-shot"));
    expect(paste).toHaveBeenCalled();
    expect(shot).toHaveBeenCalled();
  });

  it("a Tayara listing of a private seller: check the number instead", async () => {
    await render(
      app(
        createElement(LinkUnresolved, {
          why: why("no_shop", true, "tayara"),
          onPastePage: () => undefined,
          onSendShot: () => undefined,
        }),
      ),
    );
    expect(screen.getByText(/n'a pas de page de boutique sur Tayara/)).toBeTruthy();
  });

  it("a share link keeps the short links' sentence", async () => {
    await render(
      app(
        createElement(LinkUnresolved, {
          why: null,
          onPastePage: () => undefined,
          onSendShot: () => undefined,
        }),
      ),
    );
    expect(
      screen.getByText("Ce lien de partage n'a pas pu être relié à une boutique."),
    ).toBeTruthy();
    expect(screen.getByText(/^Les liens courts/)).toBeTruthy();
  });
});
