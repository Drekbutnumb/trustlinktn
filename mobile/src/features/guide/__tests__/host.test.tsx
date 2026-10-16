/**
 * The guide's host on the phone, against a fake server (`GET/PUT /me/guide`): the welcome opens by
 * itself on a first visit (never on the ordering screen, never when the server says no), "Plus
 * tard" and "Ne plus afficher" are told to the server, "Commencer" opens the first step's screen
 * and lights its part, "Suivant" moves to the next screen (and says so), "Quitter" asks first;
 * the Profil hub's entry opens the welcome, then "Pour aller plus loin" once the essentials are
 * done; a store gets its own steps.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { createElement, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { createAuthStore, type AuthUser } from "@/lib/auth/session";
import { AuthContext } from "@/lib/auth/store";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/theme";

import { useGuideAnchor } from "../anchors";
import { GuideHost } from "../components/GuideHost";
import { useGuide } from "../hooks";
import * as guideApi from "../web/api";
import type { GuideServer } from "../web/api";
import { guideStore } from "../web/store";

const mockPath = { current: "/home" };

jest.mock("expo-router", () => ({
  router: { navigate: jest.fn(), push: jest.fn(), replace: jest.fn() },
  usePathname: () => mockPath.current,
}));

jest.mock("@/lib/storage", () => ({
  KEYS: { locale: "tl_locale", theme: "tl_theme", reducedMotion: "tl_reduced_motion" },
  // reduced motion: the windows and the card arrive at once
  getItem: (key: string) => (key === "tl_locale" ? "fr" : key === "tl_reduced_motion" ? "1" : null),
  setItem: () => undefined,
  removeItem: () => undefined,
}));

jest.mock("../web/api", () => ({ getGuide: jest.fn(), putGuide: jest.fn() }));

type Mock = jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const io = guideApi as unknown as { getGuide: Mock; putGuide: Mock };
const navigate = router.navigate as unknown as jest.Mock;

const BUYER: GuideServer = {
  status: "new",
  track: "buyer",
  store_kind: null,
  store_slug: null,
  chapter: null,
  step: null,
  chapters_done: [],
  later_count: 0,
  later_max: 3,
  auto_open: true,
  open_reason: "first",
};

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function app(children: ReactNode, user: Partial<AuthUser> = {}) {
  const store = createAuthStore({ channel: false });
  store.setSession({
    accessToken: "t",
    user: { id: "u1", nickname: "amira", verified_store: false, ...user } as AuthUser,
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
        createElement(AuthContext.Provider, { value: store }, children),
      ),
    ),
  );
}

/** A screen part the guide lights up, with a size. */
function Part({ name }: { name: string }) {
  const anchor = useGuideAnchor(name);
  return (
    <View
      testID={`part-${name}`}
      {...anchor}
      onLayout={anchor.onLayout}
      style={{ width: 300, height: 60 }}
    />
  );
}

function Entry() {
  const guide = useGuide();
  return (
    <Pressable testID="entry" onPress={() => guide.open()}>
      <Text>{guide.active ? "on" : "off"}</Text>
    </Pressable>
  );
}

async function sized(testID: string) {
  await fireEvent(screen.getByTestId(testID), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 60 } },
  });
}

/** The overlay gets the screen's size (the card is drawn once it is known). */
async function sizeTour() {
  await fireEvent(screen.getByTestId("guide-tour"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 812 } },
  });
}

async function flush(ms = 0) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockPath.current = "/home";
  navigate.mockReset();
  io.getGuide.mockReset();
  io.putGuide.mockReset();
  io.putGuide.mockImplementation((action: unknown, chapter: unknown, step: unknown) =>
    Promise.resolve({
      ...BUYER,
      status: action === "later" ? "later" : action === "dismiss" ? "dismissed" : "active",
      chapter: chapter ?? null,
      step: step ?? null,
      auto_open: false,
      open_reason: null,
    }),
  );
});

afterEach(() => {
  guideStore.reset();
  jest.useRealTimers();
});

describe("the guide opening by itself", () => {
  it("shows the welcome on a first visit, with the essentials", async () => {
    io.getGuide.mockResolvedValue(BUYER);
    await render(app(<GuideHost />));
    await flush();
    expect(screen.queryByTestId("guide-welcome")).toBeNull();
    await flush(800);
    expect(screen.getByTestId("guide-welcome")).toBeTruthy();
    expect(screen.getByText("Bienvenue sur TrustLinkTN, amira.")).toBeTruthy();
    expect(screen.getByText("L'ESSENTIEL · 6 ÉTAPES · 3 MIN")).toBeTruthy();
    expect(screen.getByText("Vérifier avant de payer")).toBeTruthy();
    expect(screen.getByText("Ce que les autres voient de vous")).toBeTruthy();
  });

  it("never opens on the ordering screen, nor when the server says no", async () => {
    io.getGuide.mockResolvedValue(BUYER);
    mockPath.current = "/checkout";
    const { unmount } = await render(app(<GuideHost />));
    await flush(2000);
    expect(screen.queryByTestId("guide-welcome")).toBeNull();
    await unmount();
    guideStore.reset();
    mockPath.current = "/home";
    io.getGuide.mockResolvedValue({ ...BUYER, auto_open: false, open_reason: null });
    await render(app(<GuideHost />));
    await flush(2000);
    expect(screen.queryByTestId("guide-welcome")).toBeNull();
  });

  it('tells the server "Plus tard" and "Ne plus afficher"', async () => {
    io.getGuide.mockResolvedValue(BUYER);
    await render(app(<GuideHost />));
    await flush(800);
    await fireEvent.press(screen.getByTestId("guide-later"));
    await flush();
    expect(io.putGuide).toHaveBeenCalledWith("later", undefined, undefined);
    await flush(600);
    expect(screen.queryByTestId("guide-welcome")).toBeNull();
  });

  it("offers to resume where she was", async () => {
    io.getGuide.mockResolvedValue({
      ...BUYER,
      status: "active",
      chapter: "essentials",
      step: "claim",
      open_reason: "resume",
    });
    await render(app(<GuideHost />));
    await flush(800);
    expect(screen.getByTestId("guide-resume")).toBeTruthy();
    expect(
      screen.getByText("Vous étiez à l'étape 4 sur 6 : Déposer une réclamation."),
    ).toBeTruthy();
  });
});

describe("the steps", () => {
  it("opens the first step's screen, lights its part, then moves on", async () => {
    io.getGuide.mockResolvedValue(BUYER);
    const view = await render(
      app(
        <>
          <GuideHost />
          <Part name="check-box" />
        </>,
      ),
    );
    await sized("part-check-box");
    await flush(800);
    await fireEvent.press(screen.getByTestId("guide-start"));
    await sizeTour();
    await flush();
    expect(io.putGuide).toHaveBeenCalledWith("start", "essentials", "check");
    expect(navigate).toHaveBeenCalledWith("/check");
    expect(screen.getByTestId("guide-tour").props["data-phase"]).toBe("moving");
    expect(screen.getByText("Ouverture de la page…")).toBeTruthy();
    expect(screen.getByText("L'essentiel · 1 / 6")).toBeTruthy();
    expect(screen.getByTestId("guide-title").props.children).toBe("Vérifier avant de payer");
    // no "Retour" on the first step
    expect(screen.queryByTestId("guide-back")).toBeNull();

    // the screen opened
    mockPath.current = "/check";
    await view.rerender(
      app(
        <>
          <GuideHost />
          <Part name="check-box" />
        </>,
      ),
    );
    await flush(400);
    await flush(400);
    expect(screen.getByTestId("guide-tour").props["data-phase"]).toBe("shown");

    await fireEvent.press(screen.getByTestId("guide-next"));
    await flush();
    expect(io.putGuide).toHaveBeenCalledWith("step", "essentials", "feed");
    expect(navigate).toHaveBeenLastCalledWith("/home");
    expect(screen.getByText("L'essentiel · 2 / 6")).toBeTruthy();
    expect(screen.getByTestId("guide-back")).toBeTruthy();
  });

  it("shows a step whose part is missing, never stuck", async () => {
    io.getGuide.mockResolvedValue({ ...BUYER, auto_open: false, open_reason: null });
    mockPath.current = "/check";
    await render(
      app(
        <>
          <GuideHost />
          <Entry />
        </>,
      ),
    );
    await flush();
    await fireEvent.press(screen.getByTestId("entry"));
    await flush();
    await fireEvent.press(screen.getByTestId("guide-start"));
    await sizeTour();
    await flush(3300);
    expect(screen.getByTestId("guide-tour").props["data-phase"]).toBe("missing");
    expect(screen.getByTestId("guide-missing")).toBeTruthy();
  });

  it("asks before quitting, and keeps it for later", async () => {
    io.getGuide.mockResolvedValue({ ...BUYER, auto_open: false, open_reason: null });
    mockPath.current = "/check";
    await render(
      app(
        <>
          <GuideHost />
          <Entry />
        </>,
      ),
    );
    await flush();
    await fireEvent.press(screen.getByTestId("entry"));
    await flush();
    await fireEvent.press(screen.getByTestId("guide-start"));
    await sizeTour();
    await flush(100);
    await fireEvent.press(screen.getByTestId("guide-quit"));
    expect(screen.getByText("Quitter le guide ?")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("guide-quit-stay"));
    expect(screen.queryByText("Quitter le guide ?")).toBeNull();
    await fireEvent.press(screen.getByTestId("guide-quit"));
    await fireEvent.press(screen.getByTestId("guide-quit-later"));
    await flush(400);
    expect(io.putGuide).toHaveBeenLastCalledWith("later", undefined, undefined);
    expect(screen.queryByTestId("guide-tour")).toBeNull();
    expect(screen.getByText("off")).toBeTruthy();
  });
});

describe("the entries", () => {
  it('opens the welcome, then "Pour aller plus loin" once the essentials are done', async () => {
    io.getGuide.mockResolvedValue({
      ...BUYER,
      status: "finished",
      chapters_done: ["essentials", "shop"],
      auto_open: false,
      open_reason: null,
    });
    await render(
      app(
        <>
          <GuideHost />
          <Entry />
        </>,
      ),
    );
    await flush();
    await fireEvent.press(screen.getByTestId("entry"));
    await flush();
    expect(screen.getByTestId("guide-end")).toBeTruthy();
    expect(screen.getByTestId("guide-chapter-shop")).toBeTruthy();
    expect(screen.getByText("Fait")).toBeTruthy();
    expect(screen.getByTestId("guide-chapter-community-open")).toBeTruthy();
    expect(screen.getByTestId("guide-chapter-account-open")).toBeTruthy();
  });

  it("gives a store its own essentials", async () => {
    io.getGuide.mockResolvedValue({
      ...BUYER,
      track: "store",
      store_kind: "native",
      store_slug: "safa-shop",
    });
    await render(
      app(<GuideHost />, { verified_store: true, account_type: "store", nickname: "safa" }),
    );
    await flush(800);
    expect(screen.getByText("L'ESSENTIEL · 6 ÉTAPES · 3 MIN")).toBeTruthy();
    expect(screen.getByText("Aujourd'hui")).toBeTruthy();
    expect(screen.getByText("Reliez vos pages ailleurs")).toBeTruthy();
    expect(screen.queryByText("Vérifier avant de payer")).toBeNull();
  });
});
