/**
 * The fact pages on the phone (the website's RulesScreen, PrivacyScreen, HelpScreen and FactLinks
 * tests): the numbers come from `GET /reference` and a rule is said without one until it answers,
 * the outcomes grouped by who sets them, who sees what, who to ask (guest or signed in), and "Aide"
 * following `helpHref`.
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider } from "@/components/ui";
import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { FactLinks, factHref } from "../components/FactLinks";
import { HelpScreen } from "../components/HelpScreen";
import { PrivacyScreen } from "../components/PrivacyScreen";
import { RulesScreen } from "../components/RulesScreen";
import { INFO_PAGES, STATE_LOOK, viewerLook } from "../data";
import { FACT_LINKS, PUBLIC_STATES, WHO_SEES } from "../web/data";

let mockReference: unknown = null;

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

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    useReference: () => ({
      data: mockReference,
      error: null,
      loading: false,
      reload: () => undefined,
    }),
  };
});

// the ticket window is the settings feature's (its own tests): here only that it opens
jest.mock("@/features/settings", () => {
  const { Text: RNText } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    TicketSheet: ({ open }: { open: boolean }) =>
      open
        ? jest
            .requireActual<typeof import("react")>("react")
            .createElement(RNText, null, "ticket-window")
        : null,
  };
});

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode, signedIn = false) {
  const store = createAuthStore({ channel: false });
  if (signedIn)
    store.setSession({
      accessToken: "t",
      user: { id: "u1", nickname: "amira", verified_store: false } as AuthUser,
    });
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

const reference = {
  limits: {
    default_response_window_days: 10,
    thread_turn_window_days: 5,
    thread_max_rounds_per_side: 3,
    appeal_window_days: 7,
    claim_min_photos: 1,
    corroboration_min_reporters: 2,
    ai_fast_track_threshold: 0.9,
  },
  claim_types: [{ response_window_days: 7 }, { response_window_days: 14 }],
  claim_outcomes: [
    { code: "refunded", set_by: "both_parties" },
    { code: "no_response", set_by: "system" },
    { code: "contradicted", set_by: "moderator" },
    { code: "odd", set_by: "nobody" },
  ],
  names: {},
  descriptions: {},
};

beforeEach(() => {
  jest.clearAllMocks();
  mockReference = null;
});

describe("the fact pages' data", () => {
  it("has a look for every public state and every viewer", () => {
    for (const s of PUBLIC_STATES) expect(STATE_LOOK[s.key]).toBeTruthy();
    expect(STATE_LOOK.unverified.dashed).toBe(true);
    expect(STATE_LOOK.verified.text).toBe("green");
    expect(viewerLook("nobody").dashed).toBe(true);
    expect(viewerLook("everyone").fill).toBe("panel2");
    expect(viewerLook("you")).toEqual({ border: "line", text: "text", fill: null, dashed: false });
  });

  it("links the same pages as the website's footer, 'Aide' by sign-in", () => {
    expect([...INFO_PAGES]).toEqual([...FACT_LINKS]);
    expect(factHref("rules", false)).toBe("/rules");
    expect(factHref("privacy", true)).toBe("/privacy");
    expect(factHref("help", false)).toBe("/help");
    expect(factHref("help", true)).toBe("/settings/help");
  });
});

describe("Règles des litiges", () => {
  it("says each rule without a number until the reference answers", async () => {
    await render(app(createElement(RulesScreen)));
    expect(
      screen.getByText(
        "La partie signalée répond avec une preuve, dans le délai du type de réclamation.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Après une décision d'un modérateur, chaque partie peut faire appel, dans le délai fixé par la plateforme.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/90 %/)).toBeNull();
  });

  it("reads every number from the reference, and groups the outcomes by who sets them", async () => {
    mockReference = reference;
    await render(app(createElement(RulesScreen)));
    expect(screen.getByText(/de 7 à 14 jours pour répondre/)).toBeTruthy();
    expect(screen.getByText(/qui a 5 jours pour écrire le sien/)).toBeTruthy();
    expect(screen.getByText(/au plus 3 réponses/)).toBeTruthy();
    expect(screen.getByText(/faire appel pendant 7 jours/)).toBeTruthy();
    expect(screen.getByText(/au moins 90 %/)).toBeTruthy();
    expect(screen.getByText(/À partir de 2 personnes indépendantes/)).toBeTruthy();
    // three groups; an outcome with an unknown setter is left out
    expect(screen.getByTestId("rules-outcomes-both_parties")).toBeTruthy();
    expect(screen.getByTestId("rules-outcomes-system")).toBeTruthy();
    expect(screen.getByTestId("rules-outcomes-moderator")).toBeTruthy();
    expect(screen.queryByText("odd")).toBeNull();

    await fireEvent.press(screen.getByTestId("rules-file-go"));
    expect(router.push).toHaveBeenCalledWith("/disputes/new");
  });

  it("never names a person with a label", async () => {
    mockReference = reference;
    const { toJSON } = await render(app(createElement(RulesScreen)));
    const text = JSON.stringify(toJSON()).toLowerCase();
    for (const word of ["arnaque", "escroc", "scammer", "fraudeur", "coupable"])
      expect(text).not.toContain(word);
  });
});

describe("Confidentialité", () => {
  it("shows who sees each thing, and where to export or delete one's data", async () => {
    await render(app(createElement(PrivacyScreen)));
    for (const row of WHO_SEES) expect(screen.getByTestId(`privacy-row-${row.key}`)).toBeTruthy();
    // the internal score: nobody
    expect(screen.getByText("Personne")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("privacy-data-link"));
    expect(router.push).toHaveBeenCalledWith("/settings/privacy");
  });
});

describe("Aide", () => {
  const topics = createElement(Text, null, "the-topics");

  it("a guest is asked to sign in, back to the help page after", async () => {
    await render(app(createElement(HelpScreen, { topics })));
    expect(screen.getByText("the-topics")).toBeTruthy();
    expect(
      screen.getByText(
        "Un ticket est lié à un compte : connectez-vous pour écrire à un modérateur.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId("help-ask-sign-in"));
    expect(router.push).toHaveBeenCalledWith("/sign-in?next=%2Fhelp");
  });

  it("signed in, 'Contacter un modérateur' opens the ticket window", async () => {
    await render(app(createElement(HelpScreen, { topics }), true));
    expect(screen.queryByText("ticket-window")).toBeNull();
    await fireEvent.press(screen.getByTestId("help-ask-contact"));
    expect(screen.getByText("ticket-window")).toBeTruthy();
  });
});

describe("the footer line", () => {
  it("opens each fact page; 'Aide' is Paramètres › Aide when signed in", async () => {
    await render(app(createElement(FactLinks, { withHow: true, withCopy: true }), true));
    expect(screen.getByText("© 2026 TrustLinkTN · projet de fin d'études")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("fact-link-rules"));
    expect(router.push).toHaveBeenLastCalledWith("/rules");
    await fireEvent.press(screen.getByTestId("fact-link-help"));
    expect(router.push).toHaveBeenLastCalledWith("/settings/help");
    await fireEvent.press(screen.getByTestId("fact-link-how"));
    expect(router.push).toHaveBeenLastCalledWith("/how-we-verify");
  });

  it("'Aide' is the public help page for a guest", async () => {
    await render(app(createElement(FactLinks)));
    expect(screen.queryByTestId("fact-link-how")).toBeNull();
    await fireEvent.press(screen.getByTestId("fact-link-help"));
    expect(router.push).toHaveBeenLastCalledWith("/help");
  });
});
